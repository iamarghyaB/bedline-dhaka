"use client";

import { useCallback, useContext, useEffect, useState } from "react";
import { Activity, ArrowLeftRight, BedDouble, Building2, CalendarClock, CheckCircle2, CircleAlert, ClipboardList, FileSearch, FolderInput, Globe, KeyRound, Languages, LogOut, PanelsTopLeft, RefreshCw, UsersRound, type LucideIcon } from "lucide-react";
import { Access } from "./Access";
import { DirectoryFields, Sources, Team } from "./Administration";
import { ClaimForm, Imports, Review, Seo } from "./Review";
import { Outlook, Referrals, UnitDesk } from "./UnitDesk";
import { ApiError, Empty, Language, Panel, PublicBoardLink, Row, api, formatTime, useText, type Command, type Locale } from "./common";
import type { Workspace } from "./models";

type Tab = "desk"|"requests"|"outlook"|"sources"|"directory"|"team"|"review"|"imports"|"seo"|"activity";
type Stage = "loading"|"signedout"|"claim"|"ready"|"unavailable";
type Props = {demo:boolean;initialLocale:Locale;setup:boolean;authError:boolean};
export function Portal(props:Props) {
  const [locale,setLocale]=useState(props.initialLocale);
  return <Language.Provider value={locale}><Shell {...props} changeLanguage={()=>{
    const next=locale==="bn"?"en":"bn";setLocale(next);
    const url=new URL(window.location.href);url.searchParams.set("lang",next);history.replaceState(null,"",url);
  }}/></Language.Provider>;
}
function Shell({demo,setup,authError,changeLanguage}:Props & {changeLanguage:()=>void}) {
  const t=useText(),locale=useContext(Language);
  const [workspace,setWorkspace]=useState<Workspace|null>(null);
  const [stage,setStage]=useState<Stage>(setup?"signedout":"loading");
  const [tab,setTab]=useState<Tab>("desk"),[unitId,setUnitId]=useState("");
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState<{message:string;error:boolean}|null>(null);
  const refresh=useCallback(async()=>{
    try {
      const snapshot=await api<Workspace>("/api/portal");
      setWorkspace(snapshot);setStage("ready");setUnitId(id=>snapshot.units.some(u=>u.id===id)?id:(snapshot.units[0]?.id ?? ""));
    } catch(e) {
      if(e instanceof ApiError && e.status===401) {setWorkspace(null);setStage("signedout");return;}
      if(e instanceof ApiError && e.code==="NO_MEMBERSHIP") {setWorkspace(null);setStage("claim");return;}
      setWorkspace(null);setStage("unavailable");setNotice({message:e instanceof Error?e.message:"Workspace unavailable.",error:true});
    }
  },[]);
  useEffect(()=>{
    if(setup)return;
    const timer=window.setTimeout(()=>void refresh(),0);
    return ()=>window.clearTimeout(timer);
  },[setup,refresh]);
  const command:Command=async(action,data)=>{
    if(busy)return null;
    setBusy(true);setNotice(null);
    try{
      const result=await api<Record<string,unknown>>("/api/portal",{action,data});
      if(stage!=="claim") await refresh();
      setNotice({error:false,message:action==="claim.submit"?t("Claim submitted for platform review.","আবেদন পর্যালোচনার জন্য জমা হয়েছে।"):action==="staff.invite"?t("Invitation queued for delivery.","আমন্ত্রণ পাঠানোর জন্য যোগ করা হয়েছে।"):t("Changes saved.","পরিবর্তন সংরক্ষণ করা হয়েছে।")});
      return result;
    }catch(e) {
      const conflict=e instanceof ApiError && e.status===409 && action==="manual";
      if(conflict || e instanceof ApiError && [401,403].includes(e.status)) await refresh();
      setNotice({error:true,message:conflict?t("Another update arrived first. The latest value is shown. Check the unit again before resubmitting.","অন্য একটি আপডেট আগে এসেছে। সর্বশেষ সংখ্যা দেখানো হয়েছে। আবার যাচাই করে জমা দিন।"):e instanceof Error?e.message:t("Action failed.","কাজটি সম্পন্ন হয়নি।")});return null;
    }finally{setBusy(false);}
  };
  async function logout() {
    setBusy(true);
    try{await api("/api/auth/logout",{});setWorkspace(null);setStage("signedout");setTab("desk");setNotice(null);}
    catch(e){setNotice({message:e instanceof Error?e.message:"Sign out failed.",error:true});}
    finally{setBusy(false);}
  }
  const admin=workspace?.member.role!=="unit_staff",platform=workspace?.member.role==="platform_admin";
  const tabs:{id:Tab;name:string;icon:LucideIcon;show:boolean}[]=[
    {id:"desk",name:t("Unit desk","ইউনিট ডেস্ক"),icon:BedDouble,show:true},
    {id:"requests",name:t("Requests","অনুরোধ"),icon:ArrowLeftRight,show:true},
    {id:"outlook",name:t("Release estimates","সম্ভাব্য রিলিজ"),icon:CalendarClock,show:true},
    {id:"sources",name:t("Sources & keys","উৎস ও কী"),icon:KeyRound,show:admin},
    {id:"directory",name:t("Directory","ডিরেক্টরি"),icon:Building2,show:admin},
    {id:"team",name:t("Team","কর্মী"),icon:UsersRound,show:admin},
    {id:"review",name:t("Review inbox","পর্যালোচনা"),icon:ClipboardList,show:true},
    {id:"imports",name:t("Directory imports","ডিরেক্টরি আমদানি"),icon:FolderInput,show:platform},
    {id:"seo",name:t("Search pages","সার্চ পৃষ্ঠা"),icon:FileSearch,show:platform},
    {id:"activity",name:t("Activity log","কার্যকলাপ"),icon:Activity,show:true},
  ];
  const unit=workspace?.units.find(u=>u.id===unitId) ?? workspace?.units[0];
  const sections=workspace && unit ? {workspace,unit,command,busy} : null;
  const unitTabs:Tab[]=["desk","requests","outlook","sources","directory","team","seo"];
  return <main className="pt-shell" lang={locale}>
    <header className="pt-top"><div className="pt-brand"><span className="pt-brand-icon"><BedDouble size={22} strokeWidth={2.1}/></span>Bedline</div>
      <div className="pt-controls"><PublicBoardLink/><button className="pt-round" onClick={changeLanguage} aria-label={t("Switch to Bangla","Switch to English")}><Languages size={17}/><span>{locale==="en"?"বাংলা":"EN"}</span></button>
        {(stage==="ready" || stage==="claim" || stage==="unavailable") && <button className="pt-round" disabled={busy} onClick={()=>void logout()} title={t("Sign out","সাইন আউট")} aria-label={t("Sign out","সাইন আউট")}><LogOut size={17}/></button>}</div>
    </header>
    {notice && <div className={notice.error?"pt-flash error":"pt-flash"} role={notice.error?"alert":"status"}>{notice.error?<CircleAlert size={17}/>:<CheckCircle2 size={17}/>}<span>{notice.message}</span><button onClick={()=>setNotice(null)} aria-label={t("Dismiss","বন্ধ করুন")}>×</button></div>}
    {stage==="loading" && <div className="pt-loading" role="status"><PanelsTopLeft size={24}/>{t("Opening workspace…","কর্মক্ষেত্র খোলা হচ্ছে…")}</div>}
    {stage==="signedout" && <Access {...{demo,setup,authError}} onAccess={refresh}/>}
    {stage==="unavailable" && <div className="pt-standalone"><Panel title={t("Workspace unavailable","কর্মক্ষেত্র অনুপলব্ধ")}><button className="pt-primary" onClick={()=>void refresh()}><RefreshCw size={16}/>{t("Try again","আবার চেষ্টা")}</button></Panel></div>}
    {stage==="claim" && <div className="pt-standalone"><ClaimForm {...{command,busy}}/></div>}
    {stage==="ready" && workspace && <div className="pt-main">
      <aside className="pt-nav"><div className="pt-nav-label">{t("Workspace","কর্মক্ষেত্র")}</div>
        <nav aria-label={t("Staff workspace","কর্মীদের কর্মক্ষেত্র")}>{tabs.filter(x=>x.show).map(({id,name,icon:Icon})=><button key={id} onClick={()=>{setTab(id);setNotice(null);}} className={tab===id?"selected":""} aria-current={tab===id?"page":undefined}><Icon size={17}/>{name}</button>)}</nav>
        {demo && <div className="pt-demo"><span className="pt-dot"/>{t("Synthetic demo","কৃত্রিম ডেমো")}</div>}
      </aside>
      <section className="pt-content"><header className="pt-heading">
        <div><p className="pt-kicker">{workspace.member.role==="platform_admin"?t("Platform administrator","প্ল্যাটফর্ম প্রশাসক"):workspace.member.role==="hospital_admin"?t("Hospital administrator","হাসপাতালের প্রশাসক"):t("Unit staff","ইউনিট কর্মী")}</p><h1>{tabs.find(x=>x.id===tab)?.name}</h1></div>
        <button className="pt-round" title={t("Refresh workspace","কর্মক্ষেত্র রিফ্রেশ")} aria-label={t("Refresh workspace","কর্মক্ষেত্র রিফ্রেশ")} onClick={()=>void refresh()}><RefreshCw size={16}/></button></header>
        {unitTabs.includes(tab) && <label className="pt-unit-select"><Building2 size={18}/><span className="pt-sr">{t("Working unit","বর্তমান ইউনিট")}</span><select value={unit?.id ?? ""} onChange={e=>{setUnitId(e.target.value);setNotice(null);}}>{workspace.units.map(u=><option key={u.id} value={u.id}>{locale==="bn"?u.hospitalNameBn||u.hospitalName:u.hospitalName} · {locale==="bn"?u.branchBn||u.branch:u.branch} · {u.type}</option>)}</select></label>}
        {unitTabs.includes(tab) && !sections && <Empty>{t("No assigned units. Contact the platform administrator or review a directory import.","নির্ধারিত ইউনিট নেই। প্ল্যাটফর্ম প্রশাসকের সাথে যোগাযোগ করুন বা ডিরেক্টরি আমদানি দেখুন।")}</Empty>}
        {sections && tab==="desk" && <UnitDesk key={sections.unit.id+"-"+sections.unit.version} {...sections}/>}
        {sections && tab==="requests" && <Referrals {...sections}/>}
        {sections && tab==="outlook" && <Outlook key={sections.unit.id} {...sections}/>}
        {sections && tab==="sources" && <Sources key={sections.unit.id} {...sections}/>}
        {sections && tab==="directory" && <DirectoryFields key={sections.unit.id} {...sections}/>}
        {sections && tab==="team" && <Team key={sections.unit.id} {...sections}/>}
        {sections && tab==="seo" && <Seo key={sections.unit.id} {...sections}/>}
        {tab==="review" && <Review {...{workspace,command,busy}}/>}
        {tab==="imports" && <Imports {...{workspace,command,busy}}/>}
        {tab==="activity" && <Panel title={t("Recent activity","সাম্প্রতিক কার্যকলাপ")}>
          {workspace.audit.length ? workspace.audit.slice().sort((a,b)=>b.at.localeCompare(a.at)).map(a=><Row key={a.id}><strong>{a.action}</strong><small>{formatTime(a.at,locale)} · {a.actor}{a.unitId ? " · "+a.unitId:""}</small></Row>):<Empty>{t("Unit activity will appear here.","ইউনিটের কার্যকলাপ এখানে দেখানো হবে।")}</Empty>}
        </Panel>}
        <div className="pt-zone"><Globe size={13}/> Asia/Dhaka · UTC+06</div>
      </section>
    </div>}
  </main>;
}
