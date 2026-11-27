'use client';
import {Bookmark, MapPin, MoreHorizontal, Check, Waves, Flower2, Asterisk, Cross, Sprout, Shell, Clover, Origami, ScanHeart, Orbit, Sunset, Feather, type LucideIcon} from 'lucide-react';
import type { PublicUnit } from '@/server/types';
import {localeArea, localeName, relativeTime, statusLabel, type Lang} from '@/lib/board';

const emblems: LucideIcon[] = [Sprout,Flower2,Clover,ScanHeart,Waves,Orbit,Sunset,Origami,Feather,Shell,Asterisk,Cross];
const emblemColors = ['#f9faf1','#efe7da','#e6eddc','#ffe5b0','#e1e5e8','#d8ebe4','#ffebed','#eeeece','#eee5da','#e1e6d7'];
export function FacilityMark({unit}:{unit:PublicUnit}) {
  const idx=[...unit.hospitalId].reduce((a,c)=>a*31+c.charCodeAt(0) >>> 0,0);
  const Icon=emblems[idx%emblems.length];
  return <span className="facility-mark" style={{backgroundColor:emblemColors[idx%emblemColors.length]}}><Icon size={17} strokeWidth={1.65}/></span>
}
export function UnitCard({unit,lang,now,saved,onOpen,onSave}:{unit:PublicUnit;lang:Lang;now:number;saved:boolean;onOpen:()=>void;onSave:()=>void}) {
  const level=unit.status==='available'?Math.max(1,Math.min(4,Math.ceil(4*(unit.ready||0)/(unit.operational||4)))):0;
  return <article className={'unit-card card-'+unit.color} aria-label={localeName(unit,lang)}>
    <button className="card-open" onClick={onOpen} aria-label={(lang==='bn'?'বিস্তারিত দেখুন ':'View details for ')+localeName(unit,lang)}/>
    <div className="card-top"><span className="card-area"><MapPin size={11}/>{localeArea(unit,lang)}</span><button className={'card-save'+(saved?' is-saved':'')} title={lang==='bn'?'সংরক্ষণ':'Save hospital'} aria-label={(saved?'Unsave ':'Save ')+localeName(unit,lang)} aria-pressed={saved} onClick={onSave}><Bookmark size={13} fill={saved?'currentColor':'none'}/></button></div>
    <h3>{localeName(unit,lang)}</h3>
    <div className={'meter state-'+unit.status} aria-hidden="true">{[0,1,2,3].map(i=><i key={i} className={i<level?'on':''}/>)}</div>
    <div className="card-foot"><FacilityMark unit={unit}/><div><strong>{statusLabel(unit,lang)}</strong><small>{relativeTime(unit.verifiedAt,now,lang)}</small></div><span className="card-more" aria-hidden="true"><MoreHorizontal size={15}/></span></div>
  </article>
}
export function CheckDot(){return <span className="check-dot"><Check size={9} strokeWidth={3}/></span>}
