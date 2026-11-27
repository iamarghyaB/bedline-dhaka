"use client";

import { useContext, useState } from "react";
import { Upload, Globe } from "lucide-react";
import { Empty, Field, Form, Language, Panel, Row, formatTime, useText, type Command } from "./common";
import type { AdminProps } from "./Administration";

export function ClaimForm({command,busy}:{command:Command;busy:boolean}) {
  const t=useText();
  return <Panel title={t("Claim a hospital workspace","হাসপাতালের কর্মক্ষেত্রের আবেদন")} note={t("A platform administrator will verify your affiliation with the hospital before granting access.","অ্যাক্সেস দেওয়ার আগে প্ল্যাটফর্ম প্রশাসক হাসপাতালের সাথে আপনার সংযোগ যাচাই করবেন।")}>
    <Form onSave={f=>command("claim.submit",{facilityId:f.get("facilityId"),hospitalName:f.get("hospitalName"),contactEmail:f.get("contactEmail")})}>
      <Field label={t("Facility registry ID","প্রতিষ্ঠানের রেজিস্ট্রি আইডি")}><input name="facilityId" required maxLength={80}/></Field>
      <Field label={t("Hospital name","হাসপাতালের নাম")}><input name="hospitalName" required maxLength={160}/></Field>
      <Field label={t("Institutional contact email","প্রতিষ্ঠানের ইমেইল")}><input type="email" name="contactEmail" required maxLength={254}/></Field>
      <button className="pt-primary" disabled={busy}>{t("Submit claim","আবেদন জমা দিন")}</button>
    </Form>
  </Panel>;
}

export function Review({workspace,command,busy}:Omit<AdminProps,"unit">) {
  const t=useText(),locale=useContext(Language);
  const platform=workspace.member.role==="platform_admin";
  const reports=workspace.reports.filter(r=>r.status!=="resolved");
  const claims=workspace.claims.filter(c=>c.status==="pending");
  return <><Panel title={t("Reported discrepancies","তথ্যের অসংগতি")}>
    {!reports.length && <Empty>{t("No reports awaiting review.","পর্যালোচনার জন্য কোনো রিপোর্ট নেই।")}</Empty>}
    {reports.map(r=><Row key={r.id} controls={<button className="pt-small" disabled={busy} onClick={()=>void command("report.review",{id:r.id})}>{t("Mark resolved","সমাধান চিহ্নিত")}</button>}>
      <strong>{r.category} · {workspace.units.find(u=>u.id===r.unitId)?.hospitalName}</strong><p>{r.message}</p><small>{formatTime(r.createdAt,locale)}</small></Row>)}
  </Panel>{platform && <><Panel title={t("Hospital claims","হাসপাতালের আবেদন")}>
    {!claims.length && <Empty>{t("No claims awaiting review.","পর্যালোচনার জন্য কোনো আবেদন নেই।")}</Empty>}
    {claims.map(c=><div className="pt-review" key={c.id}><strong>{c.message}</strong><small>{c.hospitalId} · {formatTime(c.createdAt,locale)}</small>
      <Form onSave={f=>command("claim.review",{id:c.id,decision:"approve",unitId:f.get("unitId")})}>
        <Field label={t("Verified matching hospital","যাচাইকৃত সংশ্লিষ্ট হাসপাতাল")}><select name="unitId" required defaultValue=""><option value="" disabled>{t("Select hospital","হাসপাতাল নির্বাচন")}</option>{workspace.units.map(u=><option value={u.id} key={u.id}>{u.hospitalName} · {u.branch}</option>)}</select></Field>
        <label className="pt-check"><input type="checkbox" required/>{t("The hospital confirmed this claimant’s authority.","হাসপাতাল আবেদনকারীর কর্তৃত্ব নিশ্চিত করেছে।")}</label>
        <div className="pt-controls"><button className="pt-primary" disabled={busy}>{t("Approve claim","আবেদন অনুমোদন")}</button><button className="pt-small" type="button" disabled={busy} onClick={()=>void command("claim.review",{id:c.id,decision:"reject"})}>{t("Reject","প্রত্যাখ্যান")}</button></div>
      </Form></div>)}
  </Panel><Panel title={t("Failed deliveries","ব্যর্থ ডেলিভারি")}>
    {!workspace.failedDeliveries.length && <Empty>{t("No failed deliveries.","কোনো ব্যর্থ ডেলিভারি নেই।")}</Empty>}
    {workspace.failedDeliveries.map(j=><Row key={j.id} controls={<button className="pt-small" disabled={busy} onClick={()=>void command("job.retry",{id:j.id})}>{t("Retry","পুনরায় চেষ্টা")}</button>}>
      <strong>{j.kind}</strong><small>{j.attempts} · {t("attempts","প্রচেষ্টা")}</small></Row>)}
  </Panel></>}</>;
}

export function Imports({workspace,command,busy}:Omit<AdminProps,"unit">) {
  const t=useText(), [error,setError]=useState("");
  return <><Panel title={t("Preview directory import","ডিরেক্টরি আমদানি দেখুন")} note={t("Paste up to 100 rows from an authorized extract. A new branch needs hospital verification before its services appear on the public board.","অনুমোদিত উৎস থেকে সর্বোচ্চ ১০০টি সারি দিন। নতুন শাখার সেবা প্রকাশের আগে হাসপাতাল থেকে যাচাই করতে হবে।")}>
    <Form onSave={f=>{
      let rows:unknown;try{rows=JSON.parse(String(f.get("rows")));if(!Array.isArray(rows)) throw new Error();}catch{setError(t("Enter a valid JSON array of directory rows.","ডিরেক্টরি সারিযুক্ত সঠিক JSON অ্যারে দিন।"));return;}
      setError("");return command("import.preview",{source:f.get("source"),rows});
    }}>
      <Field label={t("Authorized source and extract date","অনুমোদিত উৎস ও সংগ্রহের তারিখ")}><input name="source" required maxLength={240}/></Field>
      <Field label={t("Directory rows (JSON)","ডিরেক্টরি সারি (JSON)")}><textarea name="rows" rows={5} maxLength={55000} placeholder={'[{"facilityId":"DEMO-001","branch":"Demo North","name":"Example Facility","area":"Dhaka"}]'} required/></Field>
      {error && <p className="pt-error" role="alert">{error}</p>}
      <button className="pt-primary" disabled={busy}><Upload size={16}/>{t("Validate and preview","যাচাই ও প্রিভিউ")}</button>
    </Form></Panel><Panel title={t("Import reviews","আমদানি পর্যালোচনা")}>
      {!workspace.imports.length && <Empty>{t("No imports to review.","পর্যালোচনার জন্য কোনো আমদানি নেই।")}</Empty>}
      {workspace.imports.slice().reverse().map(i=>{
        const rows=(Array.isArray(i.rows)?i.rows:[]) as {facilityId:string;name:string;branch:string;area:string}[];
        const errors=(Array.isArray(i.errors)?i.errors:[]) as {row:number;message:string}[];
        const duplicates=Array.isArray(i.duplicates)?i.duplicates:[];
        return <details className="pt-details" key={i.id}><summary>{String(i.source)} <span className="pt-tag">{String(i.status)}</span></summary>
          <p className="pt-note">{rows.length} {t("new","নতুন")} · {duplicates.length} {t("duplicates","পুনরাবৃত্তি")} · {errors.length} {t("invalid","অবৈধ")}</p>
          {rows.map(r=><Row key={r.facilityId+r.branch}><strong>{r.name}</strong><small>{r.facilityId} · {r.branch} · {r.area}</small></Row>)}
          {errors.map(e=><p className="pt-error" key={e.row}>{e.row} · {e.message}</p>)}
          {i.status==="preview" && <button className="pt-primary" disabled={busy || !rows.length || !!errors.length} onClick={()=>void command("import.publish",{id:i.id})}>{t("Approve import","আমদানি অনুমোদন")}</button>}
        </details>;
      })}
    </Panel></>;
}

export function Seo({unit,workspace,command,busy}:AdminProps) {
  const t=useText();
  const [locale,setLocale]=useState("en");
  const row=workspace.seo.find(r=>r.unitId===unit.id && r.locale===locale);
  return <Panel title={t("Hospital search page","হাসপাতালের সার্চ পৃষ্ঠা")}>
    <Field label={t("Page language","পৃষ্ঠার ভাষা")}><select value={locale} onChange={e=>setLocale(e.target.value)}><option value="en">English</option><option value="bn">বাংলা</option></select></Field>
    <SeoFields key={[unit.id,locale,row?.updatedAt].join("-")} locale={locale} record={row} {...{unit,workspace,command,busy}}/>
  </Panel>;
}
function SeoFields({locale,record,unit,command,busy}:AdminProps & {locale:string;record?:Record<string,unknown>}) {
  const t=useText();
  const [title,setTitle]=useState(String(record?.title ?? (locale==="bn" ? unit.hospitalNameBn || unit.hospitalName : unit.hospitalName)));
  const [description,setDescription]=useState(String(record?.description ?? ""));
  const [slug,setSlug]=useState(String(record?.slug ?? unit.slug));
  return <Form onSave={f=>command("seo.save",{...(record?{id:record.id}:{}),unitId:unit.id,locale,title,description,slug,image:f.get("image"),published:f.has("published"),indexable:f.has("indexable")})}>
    <Field label={t("Page title","পৃষ্ঠার শিরোনাম")}><input value={title} onChange={e=>setTitle(e.target.value)} required maxLength={100}/></Field>
    <Field label={t("Description","বিবরণ")}><textarea value={description} onChange={e=>setDescription(e.target.value)} maxLength={280} required rows={3}/></Field>
    <Field label={t("URL slug","URL স্লাগ")}><input value={slug} pattern="[a-z0-9]+(-[a-z0-9]+)*" onChange={e=>setSlug(e.target.value)} required maxLength={90}/></Field>
    <Field label={t("Social image path","সামাজিক ছবির পাথ")}><input name="image" defaultValue={String(record?.image ?? "")} placeholder="/images/hospital.webp" maxLength={180}/></Field>
    <div className="pt-preview"><span><Globe size={15}/> /{locale}/hospital/{slug}</span><strong>{title}</strong><p>{description}</p></div>
    <label className="pt-check"><input type="checkbox" name="published" defaultChecked={record?.published===true}/>{t("Publish this page","পৃষ্ঠা প্রকাশ করুন")}</label>
    <label className="pt-check"><input type="checkbox" name="indexable" disabled={unit.demo} defaultChecked={!unit.demo && record?.indexable===true}/>{unit.demo?t("Search indexing is disabled for demo facilities","ডেমো প্রতিষ্ঠানের জন্য সার্চ ইনডেক্সিং বন্ধ"):t("Include in search indexes and sitemap","সার্চ ইনডেক্স ও সাইটম্যাপে অন্তর্ভুক্ত করুন")}</label>
    <button className="pt-primary" disabled={busy}>{t("Save page","পৃষ্ঠা সংরক্ষণ")}</button>
  </Form>;
}
