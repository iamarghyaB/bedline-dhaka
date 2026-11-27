import type { PublicUnit, UnitType } from '@/server/types';

export type Lang = 'en' | 'bn';
export type View = 'board' | 'directory' | 'saved' | 'forecasts';
export type Settings = { area: string; type: string; ownership: string; emergency: boolean };
export const initialSettings: Settings = {area: '', type: '', ownership: '', emergency: false};
export const serviceGroups = [
  {en: 'Adult ICU', bn: 'অ্যাডাল্ট আইসিইউ', types: ['Adult ICU'], color: '#e9b4df'},
  {en: 'Neonatal ICU', bn: 'নবজাতক আইসিইউ', types: ['NICU'], color: '#bdb0d8'},
  {en: 'Pediatric ICU', bn: 'শিশু আইসিইউ', types: ['PICU'], color: '#c1b0dc'},
  {en: 'Cardiac care', bn: 'কার্ডিয়াক কেয়ার', types: ['CCU'], color: '#e6cd11'},
  {en: 'Other units', bn: 'অন্যান্য ইউনিট', types: ['HDU','Ward','Cabin'], color: '#c3c3bb'},
];
export const types: UnitType[] = ['Adult ICU', 'NICU', 'PICU', 'CCU', 'HDU', 'Ward', 'Cabin'];
export const localeName = (u: PublicUnit, lang: Lang) => lang === 'bn' ? u.hospitalNameBn || u.hospitalName : u.hospitalName;
export const localeArea = (u: PublicUnit, lang: Lang) => lang === 'bn' ? u.areaBn || u.area : u.area;
export const num = (n: number, lang: Lang) => n.toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-GB');
export const slugify = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
export const clockDate = (iso: string, lang: Lang) => new Intl.DateTimeFormat(lang === 'bn' ? 'bn-BD':'en-GB', {timeZone:'Asia/Dhaka',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hour12:true}).format(new Date(iso));
export function expireUnit(u: PublicUnit, now: number): PublicUnit {
  if ((u.status === 'available' || u.status === 'full' || u.status === 'closed') && (!u.expiresAt || !Number.isFinite(Date.parse(u.expiresAt)) || Date.parse(u.expiresAt) <= now)) return {...u, status:'stale', ready:null};
  return u;
}
export function statusLabel(u: PublicUnit, lang: Lang) {
  if (u.status === 'available') return lang === 'bn' ? num(u.ready || 0,lang)+'টি বেড প্রস্তুত' : num(u.ready || 0,lang)+(u.ready === 1?' bed ready':' beds ready');
  const labels = {full:['At capacity','সব বেড পূর্ণ'], stale:['Update needed','নতুন তথ্য প্রয়োজন'], unreported:['Awaiting report','তথ্য আসেনি'], closed:['Temporarily closed','সাময়িক বন্ধ']};
  return labels[u.status][lang === 'bn'?1:0];
}
export function relativeTime(iso: string | null, now: number, lang: Lang) {
  if (!iso) return lang === 'bn' ? 'যাচাইয়ের অপেক্ষায়' : 'No verification yet';
  const mins = Math.max(0,Math.floor((now-Date.parse(iso))/60000));
  const t = mins < 60 ? (lang==='bn'?num(mins,lang)+' মিনিট':mins+'m') : mins < 1440 ? (lang==='bn'?num(Math.floor(mins/60),lang)+' ঘণ্টা':Math.floor(mins/60)+'h') : (lang==='bn'?num(Math.floor(mins/1440),lang)+' দিন':Math.floor(mins/1440)+'d');
  if(mins===0) return lang==='bn'?'এইমাত্র যাচাই':'Checked just now';
  return lang==='bn'? t + ' আগে যাচাই':'Checked '+t+' ago';
}

const hourMs=3_600_000;
export type ShiftHours=[number,number,number];
export function forecastShifts(now:number, hours:ShiftHours){
  const dhakaOffset=6*hourMs;
  const today=Math.floor((now+dhakaOffset)/(24*hourMs))*24*hourMs-dhakaOffset;
  const bounds=[...hours.map(h=>today+h*hourMs),...hours.map(h=>today+(h+24)*hourMs),today+(hours[0]+48)*hourMs];
  const next=bounds.findIndex(b=>b>now);
  return [
    {id:'next',start:bounds[next],end:bounds[next+1]},
    {id:'morning',start:bounds[3],end:bounds[4]},
    {id:'evening',start:bounds[4],end:bounds[5]},
  ].filter(({start,end},i,all)=>all.findIndex(s=>s.start===start&&s.end===end)===i);
}

export function forecastBucket(start:number,end:number,shifts:ReturnType<typeof forecastShifts>){
  return shifts.find(s=>start>=s.start&&end<=s.end)?.id??'ranges';
}
