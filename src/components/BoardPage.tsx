import { Board } from './Board';
import { listUnits } from '@/server/core';
import { directory, localizedUnit } from '@/server/directory';
import { isDemo } from '@/server/store';
import { deliveryConfigured } from '@/server/jobs';
import type { Lang, ShiftHours, View } from '@/lib/board';

export type BoardQuery={view?:string;q?:string};
async function liveSnapshot() {
  const units=await listUnits().catch(()=>null);
  return {units,time:Date.now()};
}
function configuredShifts():ShiftHours {
  const hours=process.env.FORECAST_SHIFT_HOURS?.split(',').map(Number);
  if(hours?.length===3&&hours.every((h,i)=>Number.isInteger(h)&&h>=0&&h<24&&(i===0||h>hours[i-1])))return hours as ShiftHours;
  return [6,14,22];
}
export async function BoardPage({lang,query}:{lang:Lang;query:BoardQuery}) {
  const demo=isDemo();
  const [stable,{units:live,time}]=await Promise.all([directory(),liveSnapshot()]);
  const selected:View=query.view==='directory'||query.view==='saved'||query.view==='forecasts'?query.view:'board';
  return <div className="app-shell"><Board
    initialUnits={(live??stable.units).map(u=>localizedUnit(u,lang,stable.seo))}
    initialFailure={live===null}
    initialTime={time}
    initialView={selected}
    initialSearch={typeof query.q==='string'?query.q.slice(0,100):''}
    shiftHours={configuredShifts()}
    demo={demo}
    requestsEnabled={demo?process.env.BED_REQUESTS_ENABLED!=='false':process.env.BED_REQUESTS_ENABLED==='true'&&deliveryConfigured()}
    alertsEnabled={demo?process.env.ALERTS_ENABLED!=='false':process.env.ALERTS_ENABLED==='true'&&deliveryConfigured()}
    lang={lang}/></div>;
}
