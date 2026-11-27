import type {Metadata} from 'next';
import { notFound } from 'next/navigation';
import { BoardPage, type BoardQuery } from '@/components/BoardPage';
export const dynamic='force-dynamic';
export const runtime='nodejs';
type Props={params:Promise<{locale:string}>;searchParams:Promise<BoardQuery>};
export async function generateMetadata({params}:Props):Promise<Metadata>{
  const {locale}=await params;
  return {title:locale==='bn'?'ঢাকার আইসিইউ বেড খুঁজুন':'Dhaka ICU bed finder', alternates:{canonical:'/'+locale,languages:{en:'/en',bn:'/bn'}},robots:{index:false,follow:true}};
}
export default async function LocaleHome({params,searchParams}:Props){
  const {locale}=await params;
  if(locale!=='en'&&locale!=='bn')notFound();
  return <BoardPage lang={locale} query={await searchParams}/>;
}
