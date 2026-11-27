'use client';
import {useEffect} from 'react';
import type {Lang} from '@/lib/board';

export function DocumentLanguage({lang}:{lang:Lang}){
  useEffect(()=>{document.documentElement.lang=lang;return()=>{document.documentElement.lang='en'}},[lang]);
  return null;
}
