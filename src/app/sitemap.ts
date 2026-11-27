import type { MetadataRoute } from 'next';
import { directory, localizedUnit, siteURL } from '@/server/directory';
import { isDemo } from '@/server/store';
import { slugify, type Lang } from '@/lib/board';

export const dynamic='force-dynamic';
export default async function sitemap():Promise<MetadataRoute.Sitemap>{
  if(isDemo()||process.env.APP_MODE!=='live'||(process.env.VERCEL_ENV&&process.env.VERCEL_ENV!=='production'))return [];
  const {units,seo}=await directory();
  if(!units.length)return [];
  const href=(lang:Lang,path:string)=>new URL('/'+lang+path,siteURL()).href;
  const common=['/city/dhaka',...new Set(units.map(u=>'/area/'+slugify(u.area))),...new Set(units.map(u=>'/service/'+slugify(u.type)))];
  return (['en','bn'] as const).flatMap(lang=>[
    ...common.map(path=>({url:href(lang,path),alternates:{languages:{en:href('en',path),bn:href('bn',path)}}})),
    ...units.filter(u=>seo.some(s=>s.unitId===u.id&&s.locale===lang&&s.published&&s.indexable)).map(u=>{
      const path=(l:Lang)=>'/hospital/'+localizedUnit(u,l,seo).slug;
      return {url:href(lang,path(lang)),alternates:{languages:{en:href('en',path('en')),bn:href('bn',path('bn'))}}};
    }),
  ]);
}
