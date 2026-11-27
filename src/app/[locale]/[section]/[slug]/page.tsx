import type { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { ArrowLeft, ArrowUpRight, Globe2, MapPin, Phone, Stethoscope } from 'lucide-react';
import { Brand } from '@/components/Brand';
import { DocumentLanguage } from '@/components/DocumentLanguage';
import { localeArea, localeName, num, slugify, type Lang } from '@/lib/board';
import { lookup, sections, siteURL, type DirectorySection } from '@/server/directory';
import { isDemo } from '@/server/store';
import './profile.css';

export const revalidate=300;
export const runtime='nodejs';
type Props={params:Promise<{locale:string;section:string;slug:string}>};
async function load({params}:Props){
  const {locale,section,slug}=await params;
  if((locale!=='en'&&locale!=='bn')||!sections.includes(section as DirectorySection)||!/^[a-z0-9][a-z0-9-]{0,95}$/.test(slug))notFound();
  const data=await lookup(locale, section as DirectorySection,slug);
  if(data.alias&&data.alias!==slug)permanentRedirect('/'+locale+'/hospital/'+data.alias);
  if(!data.matched)notFound();
  const u=data.units[0];
  const t=(en:string,bn:string)=>locale==='bn'?bn:en;
  const title=data.custom?.title??(section==='hospital'?localeName(u,locale):section==='area'?localeArea(u,locale):section==='service'?u.type+' · '+t('Dhaka','ঢাকা'):t('Dhaka hospital directory','ঢাকার হাসপাতাল ডিরেক্টরি'));
  const description=data.custom?.description??t('Hospital services, admissions contacts and referral information from the Bedline Dhaka directory.','Bedline ঢাকা ডিরেক্টরিতে হাসপাতালের সেবা, ভর্তি ডেস্ক ও রেফারেলের তথ্য।');
  const route='/'+locale+'/'+section+'/'+slug;
  const alternate='/'+(locale==='en'?'bn':'en')+'/'+section+'/'+(data.altSlug??slug);
  const index=!isDemo()&&data.units.length>0&&(section!=='hospital'||data.custom?.indexable===true);
  return {locale:locale as Lang,section,data,title,description,route,alternate,index,t};
}
export async function generateMetadata(props:Props):Promise<Metadata>{
  const {title,description,locale,route,alternate,index,data}=await load(props);
  return {metadataBase:siteURL(),title,description,robots:{index,follow:true},
    alternates:{canonical:route,languages:{[locale]:route,[locale==='en'?'bn':'en']:alternate}},
    openGraph:{type:'website',title,description,url:route,locale:locale==='en'?'en_BD':'bn_BD',images:data.custom?.image?[data.custom.image]:undefined}};
}
export default async function Profile(props:Props){
  const {locale,section,data,title,description,route,alternate,index,t}=await load(props);
  const u=data.units[0],demo=isDemo();
  const link=(lang:Lang,part:string,id:string)=>'/'+lang+'/'+part+'/'+encodeURIComponent(id);
  const absolute=(relative:string)=>new URL(relative,siteURL()).href;
  const jsonLd=index?{'@context':'https://schema.org','@graph':[
    {'@type':'Organization',name:'Bedline',url:absolute('/'+locale+'/city/dhaka')},
    {'@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:t('Dhaka directory','ঢাকা ডিরেক্টরি'),item:absolute('/'+locale+'/city/dhaka')},...(section!=='city'?[{'@type':'ListItem',position:2,name:title,item:absolute(route)}]:[])]},
    ...(section==='hospital'?[{'@type':'Hospital',name:localeName(u,locale),url:absolute(route),telephone:u.phone||undefined,address:{'@type':'PostalAddress',addressLocality:'Dhaka',addressCountry:'BD'}}]:[]),
  ]}:null;
  return <div className="profile-shell" lang={locale}>
    <DocumentLanguage lang={locale}/>
    {jsonLd&&<script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(jsonLd).replace(/</g,'\\u003c')}}/>}
    <header className="profile-top"><a href={'/'+locale}><Brand/></a><a href={alternate} className="btn"><Globe2/>{t('বাংলা','English')}</a></header>
    <main className="profile-main"><nav aria-label={t('Breadcrumb','নেভিগেশন')}><a href={'/'+locale}><ArrowLeft size={15}/>{t('Availability board','বেড বোর্ড')}</a>{section!=='city'&&<a href={'/'+locale+'/city/dhaka'}>{t('Dhaka directory','ঢাকা ডিরেক্টরি')}</a>}</nav>
      <div className="profile-hero">{demo&&<span className="demo-inline">{t('Synthetic demo directory','কাল্পনিক ডেমো ডিরেক্টরি')}</span>}<h1>{title}</h1><p>{description}</p></div>
      {section==='hospital'&&u?<><section className="profile-section"><h2>{t('Admissions desk','ভর্তি ডেস্ক')}</h2><p><MapPin size={15}/> {localeArea(u,locale)} · {locale==='bn'?u.branchBn:u.branch}</p><div className="detail-contacts">{u.phone?<a href={'tel:'+u.phone} className="btn primary"><Phone/>{t('Call admissions','ভর্তি ডেস্কে কল')}</a>:<span className="contact-note">{t('No verified desk number','যাচাইকৃত ডেস্ক নম্বর নেই')}</span>}{u.directionsUrl&&<a className="btn" href={u.directionsUrl}>{t('Directions','দিকনির্দেশ')} <ArrowUpRight size={15}/></a>}</div></section>
      <section className="profile-section"><h2><Stethoscope size={17}/> {u.type}</h2><dl className="facts">{[[t('Operational beds','চালু বেড'),u.operational],[t('Installed beds','স্থাপিত বেড'),u.installed],[t('Daily bed charge','দৈনিক বেড চার্জ'),u.dailyTariff,'৳ '],[t('Deposit','অগ্রিম'),u.deposit,'৳ ']].map(([label,value,prefix])=><div key={label}><dt>{label}</dt><dd>{typeof value==='number'?(prefix??'')+num(value,locale):t('Unreported','তথ্য আসেনি')}</dd></div>)}</dl>{(u.inclusions||u.extras)&&<p>{[u.inclusions,u.extras].filter(Boolean).join(' · ')}</p>}{u.verifiedOn&&<p>{t('Directory last verified','ডিরেক্টরির শেষ যাচাই')} · {new Intl.DateTimeFormat(locale==='bn'?'bn-BD':'en-GB',{dateStyle:'medium',timeZone:'Asia/Dhaka'}).format(new Date(u.verifiedOn))}</p>}<p>{t('Availability changes. Confirm admission with the hospital desk.','বেডের তথ্য বদলাতে পারে। হাসপাতাল ডেস্কে ভর্তি নিশ্চিত করুন।')}</p><a className="btn primary" href={'/'+locale+'?q='+encodeURIComponent(localeName(u,locale))}>{t('Check latest bed reports','সর্বশেষ বেডের তথ্য')} <ArrowUpRight/></a></section></>:
      <section className="profile-section"><h2>{t('Hospital units','হাসপাতাল ও ইউনিট')}</h2>
      {!data.units.length&&<p>{t('There are no verified listings yet.','এখনও কোন যাচাই করা তথ্য নেই।')}</p>}
      <ul className="profile-list">{data.units.map(h=><li key={h.id}><a href={link(locale,'hospital',h.slug)}><strong>{localeName(h,locale)}</strong><span>{localeArea(h,locale)} · {h.type}</span><ArrowUpRight size={15}/></a></li>)}</ul>
      {section==='city'&&data.units.length>0&&<nav aria-label={t('Browse by area and service','এলাকা ও সেবা অনুযায়ী দেখুন')} className="local-links">{Array.from(new Map(data.units.map(u=>[u.area,localeArea(u,locale)]))).map(([s,label])=><a className="btn" key={s} href={link(locale,'area',slugify(s))}>{label}</a>)}{Array.from(new Set(data.units.map(u=>u.type))).map(s=><a className="btn" key={s} href={link(locale,'service',slugify(s))}>{s}</a>)}</nav>}
      </section>}
    </main></div>;
}
