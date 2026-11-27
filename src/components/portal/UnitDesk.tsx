"use client";

import { useContext, useEffect, useState } from "react";
import { BedDouble, CalendarClock, Check, ClipboardCheck, Radio } from "lucide-react";
import type { StaffUnit, Workspace } from "./models";
import { type Command, Empty, Field, Form, Language, Panel, Row, formatTime, useText } from "./common";

export function UnitDesk({ unit, command, busy }: { unit: StaffUnit; command: Command; busy: boolean }) {
  const t = useText();
  const locale = useContext(Language);
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, []);
  const left = unit.expiresAt && now !== null ? Math.ceil((Date.parse(unit.expiresAt) - now) / 1000) : null;
  const expired = left !== null && left <= 0;
  const ready = expired ? null : unit.ready;
  const [input, setInput] = useState(String(unit.reportedReady ?? unit.ready ?? ""));
  const [closed, setClosed] = useState(unit.status === "closed");
  const [checked, setChecked] = useState(false);
  const writable = unit.source !== "API";
  return <>
    <div className="pt-metrics">
      <div className="pt-metric lilac"><span><BedDouble size={17}/>{t("Admission-ready", "ভর্তির জন্য প্রস্তুত")}</span><strong>{ready ?? "—"}</strong><small>{expired || unit.status === "stale" ? t("Verification expired", "যাচাইয়ের মেয়াদ শেষ") : unit.status === "closed" ? t("Temporarily closed", "সাময়িকভাবে বন্ধ") : unit.status === "unreported" ? t("Awaiting a report", "রিপোর্টের অপেক্ষায়") : t("Verified ready beds", "যাচাইকৃত প্রস্তুত বেড")}</small></div>
      <div className="pt-metric sand"><span><ClipboardCheck size={17}/>{t("Operational capacity", "কার্যকর ধারণক্ষমতা")}</span><strong>{unit.operational ?? "—"}</strong><small>{t("Installed beds", "স্থাপিত বেড")} · {unit.installed ?? "—"}</small></div>
      <div className="pt-metric plain"><span><Radio size={17}/>{t("Current source", "বর্তমান উৎস")}</span><strong className="pt-mode">{unit.source.replace("_"," ")}</strong><small>{t("Verified", "যাচাই")} · {formatTime(unit.verifiedAt, locale)}</small></div>
    </div>
    <Panel title={t("Verify availability", "বেডের তথ্য যাচাই")} note={t("Count beds that are staffed, prepared and available for admission. Exclude occupied, held, closed and preparing beds.", "ভর্তির জন্য প্রস্তুত ও কর্মীসহ বেড গণনা করুন। ব্যবহৃত, সংরক্ষিত, বন্ধ ও প্রস্তুতাধীন বেড বাদ দিন।")}>
      <div className="pt-status-line"><span className="pt-dot"/>{t("Verification window", "যাচাইয়ের সময়সীমা")} · {left !== null && left > 0 ? Math.floor(left/60)+"m "+(left%60)+"s" : t("Update required", "হালনাগাদ প্রয়োজন")}</div>
      {writable ? <Form onSave={() => command("manual", {unitId:unit.id,expectedVersion:unit.version,ready:closed ? 0 : Number(input),closed})}>
        <Field label={t("Ready beds now", "এখন প্রস্তুত বেড")}><input type="number" min={0} max={unit.operational ?? 10000} value={closed ? "0" : input} disabled={closed} onChange={e=>setInput(e.target.value)} required/></Field>
        <label className="pt-check"><input type="checkbox" checked={closed} onChange={e=>setClosed(e.target.checked)}/>{t("Unit temporarily closed", "ইউনিট সাময়িকভাবে বন্ধ")}</label>
        <label className="pt-check"><input type="checkbox" checked={checked} onChange={e=>setChecked(e.target.checked)} required/>{t("I checked this unit’s availability just now.", "আমি এখনই এই ইউনিটের বেড যাচাই করেছি।")}</label>
        <div className="pt-controls"><button className="pt-primary" disabled={busy || !checked}><Check size={17}/>{t("Publish verified count", "যাচাইকৃত সংখ্যা প্রকাশ")}</button>
          {unit.reportedReady!=null && !["stale","unreported"].includes(unit.status) && <button type="button" className="pt-small" disabled={busy || !checked || closed!==(unit.status==="closed") || Number(input)!==unit.reportedReady}
            onClick={()=>void command("manual",{unitId:unit.id,expectedVersion:unit.version,ready:unit.reportedReady,closed:unit.status==="closed"})}>{t("Reverify unchanged", "অপরিবর্তিত সংখ্যা পুনরায় যাচাই")}</button>}
        </div>
      </Form> : <p className="pt-notice">{t("This unit receives its verified count from the hospital system. Administrators can open a timed manual override in Sources.", "এই ইউনিট হাসপাতালের সিস্টেম থেকে তথ্য পায়। প্রশাসক উৎস ট্যাবে সময়সীমাসহ ম্যানুয়াল আপডেট চালু করতে পারেন।")}</p>}
    </Panel>
  </>;
}

function localDateTime(iso: string) {
  return new Date(Date.parse(iso) + 6*3600*1000).toISOString().slice(0,16);
}
export function Outlook({ unit, command, busy }: { unit: StaffUnit; command: Command; busy: boolean }) {
  const t = useText(), locale = useContext(Language);
  const [selected,setSelected] = useState("");
  const plan=unit.forecasts.find(x=>x.id===selected);
  return <>
    <Panel title={t("Planned releases", "সম্ভাব্য বেড খালি হওয়ার সময়")} note={t("Estimates are subject to change. All hours are shown in Dhaka time.", "অনুমান পরিবর্তন হতে পারে। সময় ঢাকার স্থানীয় সময়ে দেখানো হয়েছে।")}>
      {unit.forecasts.length ? unit.forecasts.map(f=><Row key={f.id} controls={unit.source !== "API" && <>
        <button className="pt-small" disabled={busy} onClick={()=>setSelected(f.id)}>{t("Revise", "সংশোধন")}</button>
        <button className="pt-small" disabled={busy} onClick={()=>void command("forecast",{unitId:unit.id,id:f.id,version:f.version+1,estimate:f.estimate,startsAt:f.startsAt,endsAt:f.endsAt,status:"cancelled"})}>{t("Cancel", "বাতিল")}</button></>}>
        <strong>{f.estimate} · {t("Estimated releases", "সম্ভাব্য খালি বেড")}</strong><small>{formatTime(f.startsAt,locale)} – {formatTime(f.endsAt,locale)}</small>
      </Row>) : <Empty>{t("No current release estimates.", "বর্তমান কোনো পূর্বাভাস নেই।")}</Empty>}
    </Panel>
    {unit.source !== "API" && <Panel title={plan ? t("Revise release window", "সময়সীমা সংশোধন") : t("Add release window", "সম্ভাব্য সময়সীমা যোগ")}>
      <Form key={plan?.id ?? "new"} onSave={async f=>{
        const result=await command("forecast",{unitId:unit.id,id:plan?.id ?? crypto.randomUUID(),version:(plan?.version ?? 0)+1,
          startsAt:new Date(String(f.get("start"))+":00+06:00").toISOString(),endsAt:new Date(String(f.get("end"))+":00+06:00").toISOString(),
          estimate:Number(f.get("estimate")), status:"planned"});
        if(result) setSelected("");
      }}>
        <div className="pt-grid"><Field label={t("Starts in Dhaka", "ঢাকায় শুরু")}><input type="datetime-local" name="start" defaultValue={plan && localDateTime(plan.startsAt)} required/></Field>
          <Field label={t("Ends in Dhaka", "ঢাকায় শেষ")}><input type="datetime-local" name="end" defaultValue={plan && localDateTime(plan.endsAt)} required/></Field></div>
        <Field label={t("Estimated beds", "সম্ভাব্য বেড সংখ্যা")}><input type="number" name="estimate" min={0} max={unit.operational ?? 10000} defaultValue={plan?.estimate} required/></Field>
        <div className="pt-controls"><button className="pt-primary" disabled={busy}><CalendarClock size={16}/>{t("Save estimate", "পূর্বাভাস সংরক্ষণ")}</button>{plan && <button className="pt-small" type="button" onClick={()=>setSelected("")}>{t("Stop editing", "সম্পাদনা বন্ধ")}</button>}</div>
      </Form>
    </Panel>}
  </>;
}

export function Referrals({ workspace, unit, command, busy }: { workspace: Workspace; unit: StaffUnit; command: Command; busy: boolean }) {
  const t=useText(), locale=useContext(Language);
  const requests=workspace.requests.filter(r=>r.unitId===unit.id);
  return <Panel title={t("Requests and referrals", "অনুরোধ ও রেফারেল")} note={t("Accept only after the receiving desk confirms a place. Patient records are never needed here.", "গ্রহণকারী ডেস্ক বেড নিশ্চিত করলে অনুরোধ গ্রহণ করুন।")}>
    {!requests.length && <Empty>{t("No requests for this unit.", "এই ইউনিটে কোনো অনুরোধ নেই।")}</Empty>}
    {requests.map(r=><Row key={r.id} controls={<>
      {r.status==="pending" && <><button className="pt-small dark" disabled={busy || unit.source==="API"} onClick={()=>void command("request.update",{id:r.id,status:"accepted"})}>{t("Confirm hold", "বেড নিশ্চিত")}</button><button className="pt-small" disabled={busy} onClick={()=>void command("request.update",{id:r.id,status:"declined"})}>{t("Decline", "প্রত্যাখ্যান")}</button></>}
      {r.status==="accepted" && <><button className="pt-small" disabled={busy} onClick={()=>void command("request.update",{id:r.id,status:"completed"})}>{t("Complete", "সম্পন্ন")}</button><button className="pt-small" disabled={busy} onClick={()=>void command("request.update",{id:r.id,status:"cancelled"})}>{t("Cancel", "বাতিল")}</button></>}
    </>}><strong>{r.kind === "family" ? t("Family request", "পরিবারের অনুরোধ"):t("Hospital referral", "হাসপাতাল রেফারেল")} · {r.status}</strong><small>{r.contact} · {formatTime(r.createdAt,locale)}</small>{r.status==="pending" && unit.source==="API" && <small>{t("Awaiting hospital-system acknowledgment", "হাসপাতালের সিস্টেমের স্বীকৃতির অপেক্ষায়")}</small>}</Row>)}
  </Panel>;
}
