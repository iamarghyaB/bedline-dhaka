'use client';
import {ArrowUpRight, Bell, Bookmark, Clock3, Flag, MapPin, Phone, ShieldCheck, LucideNavigation} from 'lucide-react';
import {clockDate, localeArea, localeName, num, statusLabel, type Lang} from '@/lib/board';
import type {PublicUnit} from '@/server/types';
import {FacilityMark} from './UnitCard';
import {Modal} from './Modal';
import type {FormKind} from './PublicForms';
export function UnitDetails({u,lang,close,saved,onSave,onForm,requestEnabled=true,alertEnabled=true}:{u:PublicUnit;lang:Lang;close:()=>void;saved:boolean;onSave:()=>void;onForm:(kind:FormKind)=>void;requestEnabled?:boolean;alertEnabled?:boolean}) {
  const t=(en:string,bn:string)=>lang==='bn'?bn:en;
  const unknown=t('Unreported','তথ্য আসেনি');
  const fee=(v:number|null)=>v===null?unknown:'৳ '+num(v,lang);
  return <Modal title={t('Unit details','ইউনিটের বিবরণ')} onClose={close} closeLabel={t('Close','বন্ধ করুন')}>
    <div className={'detail-hero card-'+u.color}><div className="detail-top"><FacilityMark unit={u}/><span className="tiny-tag">{u.type}</span><button onClick={onSave} className="round" aria-label={t('Save hospital','হাসপাতাল সংরক্ষণ')} aria-pressed={saved}><Bookmark size={15} fill={saved?'currentColor':'none'}/></button></div><h3>{localeName(u,lang)}</h3><p><MapPin size={14}/>{localeArea(u,lang)} · {lang==='bn'?u.branchBn:u.branch}</p></div>
    <div className="detail-content">{u.demo&&<span className="demo-inline">{t('Synthetic demo hospital','কাল্পনিক ডেমো হাসপাতাল')}</span>}
    <div className="detail-status"><span className={'status-dot '+u.status}/><strong>{statusLabel(u,lang)}</strong></div>
    <p className="small-note">{t('Bed status can change. Confirm admission with the hospital desk.','বেডের তথ্য বদলাতে পারে। ভর্তির আগে হাসপাতাল ডেস্কে নিশ্চিত করুন।')}</p>
    <dl className="facts">
      {[[t('Reporting source','তথ্যের উৎস'),u.source==='API'?t('Hospital system','হাসপাতাল সিস্টেম'):t('Staff verification','কর্মীর যাচাই')],[t('Last checked','শেষ যাচাই'),u.verifiedAt?clockDate(u.verifiedAt,lang):unknown],[t('Valid until','মেয়াদ শেষ'),u.expiresAt?clockDate(u.expiresAt,lang):unknown],[t('Operational / installed','চালু / স্থাপিত'),(u.operational===null?'—':num(u.operational,lang))+' / '+(u.installed===null?'—':num(u.installed,lang))],[t('Daily bed charge','দৈনিক বেড চার্জ'),fee(u.dailyTariff)],[t('Deposit','অগ্রিম'),fee(u.deposit)],[t('Inclusions / extras','অন্তর্ভুক্ত / অতিরিক্ত খরচ'),[u.inclusions,u.extras].filter(Boolean).join(' · ')||unknown]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
    </dl>
    <div className="detail-contacts">{u.phone?<a className="btn primary" href={'tel:'+u.phone}><Phone/>{t('Call admissions','ভর্তি ডেস্কে কল')}</a>:<span className="contact-note"><Phone size={15}/>{t('No verified desk number','যাচাইকৃত নম্বর নেই')}</span>}
    {u.directionsUrl&&<a className="btn" href={u.directionsUrl} rel="noreferrer" target="_blank"><LucideNavigation size={14}/>{t('Directions','দিকনির্দেশ')}</a>}</div>
    <h4><Clock3 size={15}/>{t('Estimated releases','সম্ভাব্য বেড খালি')}</h4>{u.forecasts.length?u.forecasts.map(f=><p className="small-note" key={f.id}>{num(f.estimate,lang)} · {clockDate(f.startsAt,lang)} – {clockDate(f.endsAt,lang)} ({t('estimate','আনুমানিক')})</p>):<p className="small-note">{t('No current forecast from this unit.','এই ইউনিটের বর্তমান পূর্বাভাস নেই।')}</p>}
    <div className="detail-actions">{requestEnabled&&u.status==='available'&&(u.source!=='API'||u.canReserve)&&<button className="btn primary" onClick={()=>onForm('request')}><ShieldCheck size={15}/>{t('Request a bed','বেডের অনুরোধ')}</button>}{alertEnabled&&<button className="btn" onClick={()=>onForm('alert')}><Bell size={15}/>{t('Get alerts','নোটিফিকেশন')}</button>}</div>
    <div className="detail-links"><a href={'/'+lang+'/hospital/'+encodeURIComponent(u.slug)}>{t('Hospital profile','হাসপাতালের প্রোফাইল')} <ArrowUpRight size={13}/></a><button onClick={()=>onForm('report')}><Flag size={12}/>{t('Report an issue','সমস্যা জানান')}</button></div></div>
  </Modal>
}
