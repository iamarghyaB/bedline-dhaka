import 'server-only';
import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { slugify, type Lang } from '@/lib/board';
import { listUnits } from './core';
import { isDemo, readStore } from './store';
import type { PublicUnit } from './types';

interface SeoCard { unitId:string; locale:Lang; slug:string; title:string; description:string; image?:string; published:boolean; indexable:boolean }
interface Alias {locale:Lang;from:string;to:string}
export const siteURL = () => new URL(process.env.SITE_URL || 'http://localhost:3000');
export function directoryOnly(unit:PublicUnit):PublicUnit {
  return {...unit,status:'unreported',ready:null,verifiedAt:null,expiresAt:null,forecasts:[]};
}
const readDirectory = async () => {
  const [units, {seo,redirects}] = await Promise.all([listUnits(),readStore(['seo','redirects'])]);
  return {units:units.map(directoryOnly),seo:seo as unknown as SeoCard[],redirects:redirects as unknown as Alias[]};
};
const cachedDirectory=unstable_cache(readDirectory,['verified-directory-v1'],{revalidate:300,tags:['hospital-directory']});
export const directory = cache(async () => {
  try{return await (isDemo()?readDirectory():cachedDirectory())}
  catch{return {units:[] as PublicUnit[],seo:[] as SeoCard[],redirects:[] as Alias[]}}
});
export function localizedUnit(unit:PublicUnit,lang:Lang,seo:SeoCard[]) {
  const custom=seo.find(s=>s.unitId===unit.id&&s.locale===lang&&s.published);
  return custom?{...unit,slug:custom.slug}:unit;
}
export const localizeUnits=async (units:PublicUnit[],lang:Lang)=>{
  const {seo}=await directory();
  return units.map(u=>localizedUnit(u,lang,seo));
};
export type DirectorySection='hospital'|'area'|'city'|'service';
export const sections:DirectorySection[]=['hospital','area','city','service'];
export const lookup = cache(async (lang:Lang,section:DirectorySection,slug:string)=>{
  const {units,seo,redirects}=await directory();
  const local=units.map(u=>localizedUnit(u,lang,seo));
  if(section==='hospital'){
    const u=local.find(u=>u.slug===slug);
    const alias=redirects.find(a=>a.locale===lang&&a.from===slug);
    const custom=u&&seo.find(e=>e.locale===lang&&e.unitId===u.id&&e.published);
    return {units:u?[u]:[],matched:!!u,alias:alias?.to,custom:custom||undefined,altSlug:u&&localizedUnit(units.find(x=>x.id===u.id)!,lang==='en'?'bn':'en',seo).slug};
  }
  const filtered=section==='city'?local:local.filter(u=>slugify(section==='area'?u.area:u.type)===slug);
  return {units:filtered,matched:section==='city'?slug==='dhaka':filtered.length>0,alias:undefined,custom:undefined,altSlug:slug};
});
