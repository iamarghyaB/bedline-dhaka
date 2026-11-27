'use client';
import {useState, type FormEvent} from 'react';
import {ArrowUpRight, BellRing, CheckCircle2, Mail, ShieldCheck} from 'lucide-react';
import {Modal} from './Modal';
import {localeName, types, type Lang} from '@/lib/board';
import type {PublicUnit} from '@/server/types';

export type FormKind='alert'|'request'|'report';
export function PublicForm({kind,unit,units,lang,close,demo}:{kind:FormKind;unit?:PublicUnit;units:PublicUnit[];lang:Lang;close:()=>void;demo:boolean}) {
  const t=(en:string,bn:string)=>lang==='bn'?bn:en;
  const title=kind==='alert'?t('Availability alerts','বেডের নোটিফিকেশন'):kind==='report'?t('Report an issue','সমস্যা জানান'):t('Request a bed','বেডের অনুরোধ');
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState(false),[verification,setVerification]=useState('');
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault(); if(busy)return;
    const fields=Object.fromEntries(new FormData(e.currentTarget));
    const path={alert:'alerts',request:'requests',report:'reports'}[kind];
    const body=kind==='report'?{unitId:unit?.id,category:fields.category}:kind==='request'?{unitId:unit?.id,kind:fields.kind,locale:lang,email:fields.email}:{locale:lang,email:fields.email,area:fields.area,type:fields.type,consent:fields.consent==='on'};
    setError('');setBusy(true);
    try {
      const res=await fetch('/api/public/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
      const data=await res.json();
      if(!res.ok)throw new Error(data.error?.message || data.message || t('Could not submit. Try again.','পাঠানো যায়নি। আবার চেষ্টা করুন।'));
      if(data.demoVerificationUrl){const link=new URL(data.demoVerificationUrl,location.origin);if(link.origin===location.origin)setVerification(link.pathname+link.search)}
      setSuccess(true);
    } catch(err){setError(err instanceof Error?err.message:t('Connection error','সংযোগ সমস্যা'))}finally{setBusy(false)}
  }
  return <Modal title={title} onClose={close} closeLabel={t('Close','বন্ধ করুন')}>
    {success?<div className="form-success"><CheckCircle2/><h3>{kind==='report'?t('Report received','রিপোর্ট জমা হয়েছে'):t('Confirm your email','ইমেইল নিশ্চিত করুন')}</h3><p>{kind==='report'?t('The receiving desk can review this report in its inbox.','সংশ্লিষ্ট ডেস্ক ইনবক্সে রিপোর্টটি পর্যালোচনা করতে পারবে।'):demo?t('Open the local demo message to verify this address.','ঠিকানাটি যাচাই করতে লোকাল ডেমো বার্তাটি খুলুন।'):t('Follow the verification link sent to your inbox.','আপনার ইনবক্সের যাচাই লিংকটি খুলুন।')}</p>{verification&&<a href={verification} className="btn primary">{t('Open demo message','ডেমো বার্তা খুলুন')} <ArrowUpRight size={15}/></a>}</div>:
    <form className="public-form" onSubmit={submit}>
      <div className="form-intro">{kind==='alert'?<BellRing/>:<ShieldCheck/>}<p>{kind==='alert'?t('Get an email when a matching unit reports an admission-ready bed.','পছন্দের ইউনিটে প্রস্তুত বেডের তথ্য এলে ইমেইল পান।'):unit&&localeName(unit,lang)}</p></div>
      {kind==='alert'&&<div className="form-row"><label>{t('Area','এলাকা')}<select name="area" defaultValue={unit?.area}>{Array.from(new Set(units.map(u=>u.area))).sort().map(a=><option key={a} value={a}>{lang==='bn'?units.find(u=>u.area===a)?.areaBn:a}</option>)}</select></label><label>{t('Unit type','ইউনিটের ধরন')}<select name="type" defaultValue={unit?.type}>{types.map(s=><option key={s}>{s}</option>)}</select></label></div>}
      {kind==='request'&&<label>{t('Request type','অনুরোধের ধরন')}<select name="kind"><option value="family">{t('Family bed request','পরিবারের বেডের অনুরোধ')}</option><option value="referral">{t('Clinician referral','চিকিৎসকের রেফারেল')}</option></select></label>}
      {kind==='report'?<label>{t('What needs review?','কোন তথ্যটি যাচাই করা দরকার?')}<select name="category"><option value="availability">{t('Reported availability','বেডের তথ্য')}</option><option value="number">{t('Desk phone number','ডেস্কের নম্বর')}</option><option value="price">{t('Tariff or deposit','খরচ বা অগ্রিম')}</option></select></label>:<label><span><Mail size={14}/> {t('Email address','ইমেইল ঠিকানা')}</span><input required name="email" type="email" maxLength={254} placeholder="name@example.com" autoComplete="email"/></label>}
      {kind==='alert'&&<label className="checkbox"><input required type="checkbox" name="consent"/>{t('I agree to receive availability emails for this unit type and area.','এই এলাকা ও ইউনিটের জন্য ইমেইল পেতে সম্মত আছি।')}</label>}
      {kind==='request'&&<p className="small-note">{t('The receiving hospital must confirm admission. Do not send medical records.','ভর্তি নিশ্চিত করবে সংশ্লিষ্ট হাসপাতাল। চিকিৎসার নথি পাঠাবেন না।')}</p>}
      {error&&<p className="form-error" role="alert">{error}</p>}
      <button disabled={busy} className="btn primary">{busy?t('Submitting…','পাঠানো হচ্ছে…'):kind==='report'?t('Submit report','রিপোর্ট পাঠান'):t('Verify email','ইমেইল যাচাই করুন')} <ArrowUpRight size={15}/></button>
    </form>}
  </Modal>
}
