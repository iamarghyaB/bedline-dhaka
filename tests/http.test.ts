import assert from "node:assert/strict";
import test from "node:test";
import { allowed, bearer, emailAddress, endpoint, HttpError, jsonInput, matchingSecret, rateLimit, requireOrigin } from "../src/server/http";
import { staffMfaRequired } from "../src/server/auth";

test("only an explicit staff MFA opt-out disables Authenticator checks", (t)=>{
  const key="STAFF_MFA_REQUIRED";
  const original=process.env[key];
  t.after(()=>{
    if(original===undefined) delete process.env[key];
    else process.env[key]=original;
  });
  delete process.env[key];
  assert.equal(staffMfaRequired(),true);
  process.env[key]="true";
  assert.equal(staffMfaRequired(),true);
  process.env[key]="false";
  assert.equal(staffMfaRequired(),false);
});

test("the request parser bounds streamed input even without content-length",async()=>{
  const input = new Request("http://localhost/api",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({value:"a".repeat(100)})});
  await assert.rejects(jsonInput(input,50),(error)=>error instanceof HttpError && error.status===413);
});
test("API errors redact unknown exceptions and carry a request ID and no-store headers",async()=>{
  const response = await endpoint(new Request("http://localhost/api"),async()=>{throw new Error("sensitive internal text");});
  assert.equal(response.status,503);
  assert.match(response.headers.get("cache-control") || "",/no-store/);
  const body = await response.json();
  assert.equal(body.error.code,"SERVICE_UNAVAILABLE");
  assert.equal(body.requestId,response.headers.get("x-request-id"));
  assert.ok(!JSON.stringify(body).includes("sensitive"));
});
test("browser writes require the canonical origin and bounded allowlists",()=>{
  const domain = process.env.APP_ORIGIN || "http://localhost";
  assert.doesNotThrow(()=>requireOrigin(new Request(domain,{headers:{origin:new URL(domain).origin}})));
  assert.throws(()=>requireOrigin(new Request(domain,{headers:{origin:"https://unrelated.invalid"}})),HttpError);
  assert.throws(()=>allowed({unitId:"one",unexpected:true},["unitId"]),HttpError);
  assert.throws(()=>emailAddress("invalid email"),HttpError);
  assert.equal(emailAddress(" desk@example.test "),"desk@example.test");
  assert.throws(()=>bearer(new Request(domain)),HttpError);
  assert.equal(matchingSecret("present",undefined),false);
});
test("independent identities retain their own local fixed-window quotas", async()=>{
  if (process.env.APP_MODE==="live" || process.env.VERCEL || process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL) return;
  const identity = crypto.randomUUID();
  for(let i=0;i<4;i++) await rateLimit("recipient",identity);
  await assert.rejects(rateLimit("recipient",identity),(e)=>e instanceof HttpError && e.retryAfter! > 0 && e.status===429);
  await assert.doesNotReject(rateLimit("recipient",crypto.randomUUID()));
});

test("the rate limiter uses the Vercel Marketplace Redis credential pair in production",async(t)=>{
  const keys=["UPSTASH_REDIS_REST_URL","UPSTASH_REDIS_REST_TOKEN","KV_REST_API_URL","KV_REST_API_TOKEN","APP_MODE"] as const;
  const previous=keys.map(key=>process.env[key]);
  delete process.env.UPSTASH_REDIS_REST_URL;
  process.env.UPSTASH_REDIS_REST_TOKEN="unpaired-token";
  process.env.KV_REST_API_URL="https://marketplace-redis.invalid";
  process.env.KV_REST_API_TOKEN="marketplace-fixture";
  process.env.APP_MODE="live";
  try {
    const request=t.mock.method(globalThis,"fetch",async(url:unknown,init:RequestInit)=>{
      assert.equal(url,"https://marketplace-redis.invalid");
      assert.equal(new Headers(init.headers).get("authorization"),"Bearer marketplace-fixture");
      return Response.json({result:[1,60]});
    });
    await rateLimit("staff","marketplace-test");
    assert.equal(request.mock.callCount(),1);
  } finally {
    t.mock.restoreAll();
    keys.forEach((key,i)=>{
      if(previous[i]===undefined) delete process.env[key];
      else process.env[key]=previous[i];
    });
  }
});
test("OpenAPI declares every partner operation and its bearer security",async()=>{
  const { readFile }=await import("node:fs/promises");
  const spec=JSON.parse(await readFile("public/openapi.json","utf8"));
  assert.equal(spec.openapi,"3.1.0");
  assert.equal(Object.keys(spec.paths).length,6);
  assert.equal(spec.components.securitySchemes.partnerKey.scheme,"bearer");
  assert.equal(spec.components.schemas.Snapshot.additionalProperties,false);
});
test("shared REST limiter sends one atomic expiring operation and rejects provider errors",async(t)=>{
  const originalUrl=process.env.UPSTASH_REDIS_REST_URL,originalToken=process.env.UPSTASH_REDIS_REST_TOKEN;
  process.env.UPSTASH_REDIS_REST_URL="https://redis.invalid";
  process.env.UPSTASH_REDIS_REST_TOKEN="fixture-credential";
  let commands=0;
  try {
    t.mock.method(globalThis,"fetch",async(_url:unknown,init:RequestInit)=>{
      const command = JSON.parse(String(init.body));
      assert.equal(command[0],"EVAL");
      assert.match(command[1],/INCR/);
      assert.match(command[1],/EXPIRE/);
      assert.ok(!String(command[3]).includes("person@example.test"));
      return Response.json({result:[++commands,600]});
    });
    for(let i=0;i<4;i++) await rateLimit("recipient","person@example.test");
    await assert.rejects(rateLimit("recipient","person@example.test"), (e)=>e instanceof HttpError && e.status===429);
    assert.equal(commands,5);
    t.mock.restoreAll();
    t.mock.method(globalThis,"fetch",async()=>new Response(null,{status:503}));
    await assert.rejects(rateLimit("recipient","other"),(e)=>e instanceof HttpError && e.code==="LIMITER_UNAVAILABLE");
  } finally {
    t.mock.restoreAll();
    if(originalUrl === undefined) delete process.env.UPSTASH_REDIS_REST_URL; else process.env.UPSTASH_REDIS_REST_URL=originalUrl;
    if(originalToken === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN; else process.env.UPSTASH_REDIS_REST_TOKEN=originalToken;
  }
});
