"use client";

import { useContext, useState } from "react";
import { Check, KeyRound, MailPlus } from "lucide-react";
import { Empty, Field, Form, Language, Panel, Row, formatTime, useText, type Command } from "./common";
import type { StaffUnit, Workspace } from "./models";

export type AdminProps = { unit:StaffUnit; workspace:Workspace; command:Command; busy:boolean };
export function Sources({unit,workspace,command,busy}:AdminProps) {
  const t=useText(),locale=useContext(Language);
  const [secret,setSecret]=useState("");
  const keys=workspace.keys.filter(k=>k.unitId===unit.id);
  return <>
    <Panel title={t("Reporting source", "রিপোর্টের উৎস")}>
      <Form onSave={f=>command("source.configure",{unitId:unit.id,source:f.get("source"),externalUnitId:f.get("externalUnitId"),apiMinutes:Number(f.get("apiMinutes")),manualMinutes:Number(f.get("manualMinutes")),canReserve:f.has("canReserve"),reminderEmail:String(f.get("reminderEmail")??"").trim(),reason:f.get("reason")})}>
        <div className="pt-grid"><Field label={t("Authority", "মূল উৎস")}><select name="source" defaultValue={unit.source==="MANUAL_OVERRIDE"?"API":unit.source}><option value="MANUAL">{t("Authorized staff", "অনুমোদিত কর্মী")}</option><option value="API">{t("Hospital system (API)", "হাসপাতাল সিস্টেম (API)")}</option></select></Field>
          <Field label={t("External unit ID", "বাহ্যিক ইউনিট আইডি")}><input name="externalUnitId" defaultValue={unit.externalUnitId ?? unit.id} required maxLength={120}/></Field></div>
        <div className="pt-grid"><Field label={t("API validity (minutes)", "API মেয়াদ (মিনিট)")}><input type="number" name="apiMinutes" defaultValue={unit.apiMinutes ?? 15} min={1} max={60} required/></Field>
          <Field label={t("Manual validity (minutes)", "ম্যানুয়াল মেয়াদ (মিনিট)")}><input type="number" name="manualMinutes" defaultValue={unit.manualMinutes ?? 30} min={1} max={120} required/></Field></div>
        <label className="pt-check"><input name="canReserve" type="checkbox" defaultChecked={unit.canReserve}/>{t("The connected system can acknowledge reservations", "সংযুক্ত সিস্টেম সংরক্ষণ নিশ্চিত করতে পারে")}</label>
        <Field label={t("Consenting shift-reminder mailbox (optional)","সম্মতিপ্রাপ্ত শিফট রিমাইন্ডার ইমেইল (ঐচ্ছিক)")}><input type="email" name="reminderEmail" defaultValue={unit.reminderEmail ?? ""} maxLength={254}/></Field>
        <Field label={t("Reason for change", "পরিবর্তনের কারণ")}><input name="reason" required maxLength={180}/></Field>
        <button className="pt-primary" disabled={busy}>{t("Save source", "উৎস সংরক্ষণ")}</button>
      </Form>
    </Panel>
    {unit.source!=="MANUAL" && <Panel title={t("Manual override", "সাময়িক ম্যানুয়াল নিয়ন্ত্রণ")} note={t("Returning to the API requires a fresh hospital observation received after this override began.", "API-তে ফেরার জন্য ম্যানুয়াল নিয়ন্ত্রণ শুরু হওয়ার পরের নতুন যাচাইকৃত রিপোর্ট প্রয়োজন।")}>
      {unit.overrideUntil && <p>{t("Expires", "মেয়াদ শেষ")} · {formatTime(unit.overrideUntil,locale)}</p>}
      <Form onSave={f=>command("override",{unitId:unit.id,action:unit.source==="MANUAL_OVERRIDE"?"end":"start",...(unit.source!=="MANUAL_OVERRIDE"?{minutes:Number(f.get("minutes"))}:{}),reason:f.get("reason")})}>
        {unit.source==="API" && <Field label={t("Duration (minutes)", "সময়কাল (মিনিট)")}><input type="number" name="minutes" min={1} max={120} defaultValue={30} required/></Field>}
        <Field label={t("Operational reason", "কারণ")}><input name="reason" required maxLength={180}/></Field><button className="pt-primary" disabled={busy}>{unit.source==="API"?t("Start override","ম্যানুয়াল নিয়ন্ত্রণ শুরু"):t("Return to API","API-তে ফিরুন")}</button>
      </Form></Panel>}
    <Panel title={t("Partner credentials", "পার্টনার কী")} note={t("Each key applies to this unit and the operations you select.", "প্রতিটি কী কেবল এই ইউনিট ও নির্বাচিত কাজের জন্য প্রযোজ্য।")}>
      {keys.map(k=><Row key={k.id} controls={k.active && <button className="pt-small" disabled={busy} onClick={()=>void command("key.revoke",{keyId:k.id})}>{t("Revoke","বাতিল")}</button>}><strong>{k.prefix}…</strong><small>{k.active?t("Active","সক্রিয়"):t("Revoked","বাতিল")} · {k.scopes.join(", ")}</small></Row>)}
      <Form onSave={async f=>{const r=await command("key.create",{unitId:unit.id,scopes:f.getAll("scopes")});if(r) setSecret(String(r.secret ?? r.key ?? r.token ?? ""));}}>
        <fieldset className="pt-options"><legend>{t("Permitted operations","অনুমোদিত কাজ")}</legend>
          {["units","availability","forecast","reservations"].map(scope=><label className="pt-check" key={scope}><input type="checkbox" name="scopes" value={scope} defaultChecked={scope==="units"}/>{scope}</label>)}
        </fieldset><button className="pt-primary" disabled={busy}><KeyRound size={16}/>{t("Generate key","কী তৈরি")}</button>
      </Form>
      {secret && <div className="pt-notice" role="status"><strong>{t("Copy this secret now. It is shown once.","এই কী এখনই কপি করুন। একবার দেখানো হয়।")}</strong><code className="pt-code">{secret}</code><button className="pt-small" onClick={()=>setSecret("")}>{t("Dismiss","বন্ধ করুন")}</button></div>}
    </Panel>
  </>;
}
export function DirectoryFields({unit,workspace,command,busy}:AdminProps) {
  const t=useText();
  const names=[
    ["hospitalName",t("Hospital name (English)","হাসপাতালের নাম (ইংরেজি)")],["hospitalNameBn",t("Hospital name (Bangla)","হাসপাতালের নাম (বাংলা)")],
    ["branch",t("Branch (English)","শাখা (ইংরেজি)")],["branchBn",t("Branch (Bangla)","শাখা (বাংলা)")],
    ["area",t("Area (English)","এলাকা (ইংরেজি)")],["areaBn",t("Area (Bangla)","এলাকা (বাংলা)")],
    ["phone",t("Verified desk number","যাচাইকৃত ডেস্ক নম্বর")],["directionsUrl",t("Verified directions URL","যাচাইকৃত মানচিত্রের লিংক")],
    ["inclusions",t("Known inclusions","অন্তর্ভুক্ত খরচ")],["extras",t("Known extras","অতিরিক্ত খরচ")],
  ] as const;
  const numbers=[["installed",t("Installed beds","স্থাপিত বেড")],["operational",t("Operational beds","কার্যকর বেড")],["dailyTariff",t("Daily bed charge (BDT)","দৈনিক বেড ভাড়া (টাকা)")],["deposit",t("Deposit (BDT)","অগ্রিম (টাকা)")]] as const;
  return <><Panel title={t("Directory and tariffs","ডিরেক্টরি ও মূল্য")} note={t("Leave unverified or unknown charges empty. Publish only details checked with the hospital.","অজানা বা অযাচাইকৃত খরচের ঘর ফাঁকা রাখুন। হাসপাতাল থেকে যাচাই করা তথ্য প্রকাশ করুন।")}>
    <Form onSave={f=>{
      const body:Record<string,unknown>={unitId:unit.id,ownership:f.get("ownership"),emergency:f.has("emergency")};
      for(const [k] of names){const v=String(f.get(k)??"").trim();body[k]=v || (k==="phone" || k==="directionsUrl" ? null : "");}
      for(const [k] of numbers){const v=f.get(k);body[k]=v===""?null:Number(v);}
      return command("directory.update",body);
    }}>
      <div className="pt-grid">{names.map(([k,label])=><Field key={k} label={label}><input name={k} type={k==="directionsUrl"?"url":"text"} defaultValue={unit[k] ?? ""} maxLength={k==="directionsUrl"?400:180}/></Field>)}
        {numbers.map(([k,label])=><Field key={k} label={label}><input type="number" min={0} name={k} defaultValue={unit[k] ?? ""}/></Field>)}</div>
      <Field label={t("Ownership","মালিকানা")}><select name="ownership" defaultValue={unit.ownership}>{["Public","Private","Nonprofit"].map(v=><option key={v}>{v}</option>)}</select></Field>
      <label className="pt-check"><input type="checkbox" name="emergency" defaultChecked={unit.emergency}/>{t("Verified emergency service","যাচাইকৃত জরুরি সেবা")}</label>
      <button className="pt-primary" disabled={busy}>{t("Save verified details","যাচাইকৃত তথ্য সংরক্ষণ")}</button>
    </Form>
  </Panel>{workspace.member.role==="platform_admin" && <Panel title={t("Verify service","সেবা যাচাই")}>
    <Form onSave={f=>command("directory.verify",{unitId:unit.id,type:f.get("type"),source:f.get("source"),attested:f.has("attested")})}>
      <Field label={t("Confirmed service","নিশ্চিত সেবা")}><select name="type" defaultValue={unit.type}>{["Adult ICU","PICU","NICU","CCU","HDU","Ward","Cabin"].map(v=><option key={v}>{v}</option>)}</select></Field>
      <Field label={t("Hospital verification source","হাসপাতালের যাচাইয়ের উৎস")}><input name="source" required maxLength={160}/></Field>
      <label className="pt-check"><input name="attested" type="checkbox" required/>{t("I confirmed the service, operational capacity and desk contact with the hospital.","হাসপাতাল থেকে সেবা, কার্যকর ধারণক্ষমতা ও ডেস্ক যোগাযোগ যাচাই করেছি।")}</label>
      <button className="pt-primary" disabled={busy}><Check size={16}/>{t("Verify and publish service","সেবা যাচাই ও প্রকাশ")}</button>
    </Form></Panel>}</>;
}
export function Team({unit,workspace,command,busy}:AdminProps) {
  const t=useText();
  const units=workspace.units.filter(u=>u.hospitalId===unit.hospitalId);
  const members=workspace.staff.filter(m=>m.hospitalId===unit.hospitalId);
  return <><Panel title={t("Hospital team","হাসপাতালের কর্মী")}>
    {!members.length && <Empty>{t("No hospital staff listed.","কোনো কর্মী তালিকাভুক্ত নেই।")}</Empty>}
    {members.map(m=><details className="pt-details" key={m.id}><summary>{m.name ?? m.userId}<span className="pt-tag">{m.active?t("Active","সক্রিয়"):t("Inactive","নিষ্ক্রিয়")}</span></summary>
      <Form onSave={f=>command("staff.save",{userId:m.userId,role:f.get("role"),unitIds:f.getAll("unitIds"),active:f.has("active"),hospitalId:unit.hospitalId})}>
        <Field label={t("Role","ভূমিকা")}><select name="role" defaultValue={m.role}><option value="unit_staff">{t("Unit staff","ইউনিট কর্মী")}</option><option value="hospital_admin">{t("Hospital administrator","হাসপাতালের প্রশাসক")}</option></select></Field>
        <fieldset className="pt-options"><legend>{t("Assigned units","নির্ধারিত ইউনিট")}</legend>{units.map(u=><label className="pt-check" key={u.id}><input name="unitIds" value={u.id} type="checkbox" defaultChecked={m.unitIds.includes(u.id)}/>{u.branch} · {u.type}</label>)}</fieldset>
        <label className="pt-check"><input name="active" type="checkbox" defaultChecked={m.active}/>{t("Active access","সক্রিয় অ্যাক্সেস")}</label>
        <button className="pt-primary" disabled={busy || m.userId===workspace.member.userId}>{t("Save permissions","অনুমতি সংরক্ষণ")}</button>
      </Form></details>)}
    </Panel><Panel title={t("Invite a colleague","সহকর্মীকে আমন্ত্রণ")}>
      <Form onSave={f=>command("staff.invite",{email:f.get("email"),role:f.get("role"),unitIds:f.getAll("unitIds")})}>
        <Field label={t("Work email","কাজের ইমেইল")}><input name="email" type="email" required maxLength={254}/></Field>
        <Field label={t("Role","ভূমিকা")}><select name="role"><option value="unit_staff">{t("Unit staff","ইউনিট কর্মী")}</option><option value="hospital_admin">{t("Hospital administrator","হাসপাতালের প্রশাসক")}</option></select></Field>
        <fieldset className="pt-options"><legend>{t("Assigned units","নির্ধারিত ইউনিট")}</legend>{units.map(u=><label className="pt-check" key={u.id}><input type="checkbox" name="unitIds" value={u.id} defaultChecked={u.id===unit.id}/>{u.branch} · {u.type}</label>)}</fieldset>
        <button className="pt-primary" disabled={busy}><MailPlus size={16}/>{t("Queue invitation","আমন্ত্রণ পাঠান")}</button>
      </Form></Panel></>;
}
