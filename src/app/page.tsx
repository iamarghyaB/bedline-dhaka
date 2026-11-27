import { BoardPage, type BoardQuery } from '@/components/BoardPage';
export const dynamic='force-dynamic';
export const runtime='nodejs';
export default async function Home({searchParams}:{searchParams:Promise<BoardQuery>}){
  return <BoardPage lang="en" query={await searchParams}/>;
}
