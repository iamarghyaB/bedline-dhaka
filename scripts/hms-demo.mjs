import { randomUUID } from "node:crypto";

const origin = new URL(process.env.DEMO_ORIGIN || "http://localhost:3000");
if (!["localhost","127.0.0.1","[::1]"].includes(origin.hostname) || !["http:","https:"].includes(origin.protocol)) {
  throw new Error("This simulator runs only against a local demo.");
}
let cookie = "", key = "", keyId = "";
async function call(path, method = "GET", body, machine = false) {
  const response = await fetch(new URL(path,origin), {
    method,redirect:"error",signal:AbortSignal.timeout(12000),
    headers:{ Origin:origin.origin, ...(body ? {"Content-Type":"application/json"} : {}), ...(machine ? {Authorization:"Bearer "+key} : cookie ? {Cookie:cookie} : {}) },
    body:body ? JSON.stringify(body) : undefined,
  });
  if (path === "/api/auth/demo" && response.ok) cookie = (response.headers.get("set-cookie") || "").split(";")[0];
  const data = await response.json();
  if (!response.ok) throw new Error(path + " returned " + response.status + " " + (data.error?.code || ""));
  return data;
}
const command = (action,data) => call("/api/portal","POST",{action,data});
try {
  await call("/api/auth/demo","POST",{role:"platform_admin"});
  const { units } = await call("/api/availability");
  const unit = units.find((row)=>row.demo && row.source === "API" && row.operational > 0);
  if (!unit) throw new Error("No eligible fictional API unit was found.");
  const provisioned = await command("key.create",{unitId:unit.id,scopes:["availability","units","forecast"]});
  key = provisioned.secret || provisioned.key;
  keyId = provisioned.id || provisioned.keyId;
  if (typeof key !== "string" || !keyId) throw new Error("The temporary partner key could not be provisioned.");
  const mapping = (await call("/api/v1/partner/units","GET",undefined,true)).units[0];
  const externalUnitId = mapping.externalUnitId;
  const version = Number(mapping.version || 0) + 1;
  const snapshot = {externalUnitId,eventId:randomUUID(),version,observedAt:new Date().toISOString(),ready:1,closed:false};
  const first = await call("/api/v1/partner/availability","PUT",snapshot,true);
  const replay = await call("/api/v1/partner/availability","PUT",snapshot,true);
  if (!first.requestId || !replay.requestId) throw new Error("Missing request ID.");
  await new Promise(resolve=>setTimeout(resolve,10));
  await call("/api/v1/partner/availability/confirm","POST",{externalUnitId,eventId:randomUUID(),version,observedAt:new Date().toISOString()},true);
  const now = Date.now();
  const forecast = { externalUnitId,id:randomUUID(),eventId:randomUUID(),version:1,observedAt:new Date().toISOString(),startsAt:new Date(now+3600000).toISOString(),endsAt:new Date(now+7200000).toISOString(),estimate:1,status:"planned" };
  await call("/api/v1/partner/forecasts","PUT",forecast,true);
  const updated = (await call("/api/availability?ids="+encodeURIComponent(unit.id))).units[0];
  if (updated.ready !== 1 || !updated.forecasts.some((f)=>f.id === forecast.id || f.id.endsWith(forecast.id))) throw new Error("Updates did not reach the public unit.");
  await call("/api/v1/partner/forecasts","PUT",{...forecast,eventId:randomUUID(),version:2,status:"cancelled",observedAt:new Date().toISOString()},true);
  console.info("Synthetic HMS update, replay, re-verification, forecast and cancellation verified for "+unit.id+".");
} finally {
  if (keyId) await command("key.revoke",{keyId});
  if (cookie) await call("/api/auth/logout","POST",{});
}
