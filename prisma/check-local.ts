import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { blankUnit } from "../src/server/seed";
import { listUnits, portal, publicCommand, staffCommand } from "../src/server/core";
import { transact } from "../src/server/store";
import type { Data } from "../src/server/types";

// Run against a freshly migrated, disposable localhost database only.
async function check() {
  const url = new URL(process.env.DATABASE_URL ?? "");
  if (url.hostname !== "127.0.0.1" || process.env.LOCAL_DATABASE_TEST !== "1" || process.env.APP_MODE !== "live")
    throw new Error("A disposable local database and LOCAL_DATABASE_TEST=1 are required.");
  const id = "test-" + randomUUID();
  const unit = {...blankUnit(id, id + "-hospital", id + "-branch"), approved: true,
    hospitalName: "Disposable test fixture", operational: 2, installed: 2};
  await transact(s => {
    s.units.push(unit);
    s.memberships.push({id:id+"-actor",userId:id,active:true,role:"unit_staff",hospitalId:unit.hospitalId,unitIds:[id]});
  });
  const db = new PrismaClient();
  try {
    const workspace = await portal(id);
    assert.equal(workspace.member.role, "unit_staff");
    assert.deepEqual(workspace.units.map(unit => unit.id), [id]);
    assert.deepEqual(workspace.keys, []);
    assert.deepEqual((await listUnits(undefined, { limit: 1 })).map(unit => unit.id), [id]);
    assert.deepEqual(await listUnits(undefined, { limit: 1, after: id }), []);
    const parallel = await Promise.allSettled([1,2].map(ready => staffCommand(id,"manual",{unitId:id,ready,expectedVersion:0})));
    assert.equal(parallel.filter(r=>r.status==="fulfilled").length,1);
    assert.equal(parallel.filter(r=>r.status==="rejected" && r.reason.code==="VERSION_CONFLICT").length,1);
    const [published] = await listUnits([id]);
    assert.equal(published.status,"available");
    await staffCommand(id,"manual",{unitId:id,ready:1,expectedVersion:published.version});
    const requestIds = await Promise.all([0,1].map(async n => {
      const intent = {email:"fixture-"+n+"@example.invalid",kind:"family",unitId:id,locale:"en"};
      const result = await publicCommand("verify.start",{kind:"request",intent}) as Data;
      assert.equal(result.demoVerificationUrl,undefined);
      const [job] = await db.$queryRaw<{data:{payload:{url:string}}}[]>`SELECT data FROM care."Outbox" WHERE data->'payload'->>'contact'=${intent.email} ORDER BY data->>'createdAt' DESC LIMIT 1`;
      const token = new URL(job.data.payload.url,"http://localhost").searchParams.get("token");
      const confirmed = await publicCommand("verify.finish",{token}) as Data;
      return confirmed.id;
    }));
    const holds=await Promise.allSettled(requestIds.map(requestId=>staffCommand(id,"request.update",{id:requestId,status:"accepted"})));
    assert.equal(holds.filter(r=>r.status==="fulfilled").length,1);
    assert.equal((await listUnits([id]))[0].ready,0);
    await assert.rejects(db.$executeRaw`UPDATE care."ServiceUnit" SET data=jsonb_set(data,'{operational}','-1'::jsonb) WHERE id=${id}`);
    console.log("PostgreSQL check passed: scoped workspace reads, directory pagination, conflicting edits, verified requests and a single winning hold.");
  } finally {await db.$disconnect();}
}
check().catch(error=>{console.error(error.message);process.exitCode=1;});
