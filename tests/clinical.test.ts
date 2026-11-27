import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  listUnits,
  partnerCommand,
  portal,
  publicCommand,
  staffCommand,
  workOutbox,
} from "../src/server/core";
import { readStore, transact } from "../src/server/store";
import { DomainError, type Data } from "../src/server/types";
import { projectUnit } from "../src/server/availability";

let location = "";
beforeEach(async () => {
  location = await mkdtemp(path.join(tmpdir(), "bedline-test-"));
  process.env.APP_MODE = "demo";
  process.env.DEMO_STORE_PATH = path.join(location, "fixture.json");
  delete process.env.REQUIRE_VERIFIED_AFTER;
});
afterEach(async () => {
  await rm(location, { recursive: true, force: true });
  delete process.env.DEMO_STORE_PATH;
  delete process.env.REQUIRE_VERIFIED_AFTER;
});
const platform = "demo-platform",
  unitId = "unit-01",
  apiUnit = "unit-02";
const hasCode = (code: string) => (error: unknown) =>
  error instanceof DomainError && error.code === code;
async function manual(ready: number) {
  const [u] = await listUnits([unitId]);
  return staffCommand("demo-staff", "manual", {
    unitId,
    expectedVersion: u.version,
    ready,
  });
}
async function key() {
  const result = (await staffCommand(platform, "key.create", {
    unitId: apiUnit,
    scopes: ["units", "availability", "forecast", "reservations"],
  })) as Data;
  return { raw: String(result.secret), id: String(result.id) };
}
async function verify(kind: "request" | "alert", intent: Data) {
  const start = (await publicCommand("verify.start", {
    kind,
    intent: { email: "fixture@example.invalid", locale: "en", ...intent },
  })) as Data;
  assert.ok(start.pendingVerification);
  const url = new URL(String(start.demoVerificationUrl), "http://localhost");
  return publicCommand("verify.finish", {
    token: url.searchParams.get("token"),
  }) as Promise<Data>;
}
test("manual updates stay scoped and parallel expected versions conflict", async () => {
  const [original] = await listUnits([unitId]);
  const values = await Promise.allSettled(
    [2, 3].map((ready) =>
      staffCommand("demo-staff", "manual", {
        unitId,
        expectedVersion: original.version,
        ready,
      }),
    ),
  );
  assert.equal(values.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(
    values.filter(
      (r) => r.status === "rejected" && hasCode("VERSION_CONFLICT")(r.reason),
    ).length,
    1,
  );
  await assert.rejects(
    staffCommand("demo-staff", "manual", {
      unitId: apiUnit,
      expectedVersion: 1,
      ready: 1,
    }),
    hasCode("UNIT_ACCESS_DENIED"),
  );
  await staffCommand(platform, "staff.save", {
    userId: "demo-staff",
    role: "unit_staff",
    unitIds: [unitId],
    active: false,
  });
  await assert.rejects(portal("demo-staff"), hasCode("INACTIVE_MEMBERSHIP"));
});
test("expiry is evaluated without a worker; zero, closed, stale and unknown differ", async () => {
  await manual(0);
  const [zero] = await listUnits([unitId]);
  assert.equal(zero.status, "full");
  assert.equal(zero.ready, 0);
  await staffCommand(platform, "manual", {
    unitId,
    expectedVersion: zero.version,
    closed: true,
    ready: 0,
  });
  assert.equal((await listUnits([unitId]))[0].status, "closed");
  await manual(2);
  const state = await readStore();
  const unit = state.units.find((u) => u.id === unitId)!;
  unit.phone = "verified-fixture-desk";
  unit.reminderEmail = "private-fixture@example.invalid";
  const stale = projectUnit(state, unit, Date.parse(unit.manual!.expiresAt));
  assert.equal(stale.status, "stale");
  assert.equal(stale.ready, null);
  assert.equal(stale.phone, unit.phone);
  assert.equal("reminderEmail" in stale, false);
  assert.equal("manual" in stale, false);
  unit.manual = null;
  assert.equal(projectUnit(state, unit).status, "unreported");
  process.env.REQUIRE_VERIFIED_AFTER = new Date(
    Date.now() + 60000,
  ).toISOString();
  assert.equal((await listUnits([unitId]))[0].ready, null);
});
test("partner replays are stable, old writes and revoked keys are rejected", async () => {
  const k = await key(),
    input = {
      externalUnitId: apiUnit,
      eventId: "snapshot",
      version: 2,
      ready: 1,
      observedAt: new Date().toISOString(),
    };
  const result = await partnerCommand(k.raw, "availability", input);
  const deadline = (await listUnits([apiUnit]))[0].expiresAt;
  assert.deepEqual(await partnerCommand(k.raw, "availability", input), result);
  assert.equal((await listUnits([apiUnit]))[0].expiresAt, deadline);
  await assert.rejects(
    partnerCommand(k.raw, "availability", { ...input, ready: 0 }),
    hasCode("EVENT_CONFLICT"),
  );
  await assert.rejects(
    partnerCommand(k.raw, "availability", {
      ...input,
      eventId: "late",
      version: 1,
    }),
    hasCode("SOURCE_VERSION"),
  );
  await assert.rejects(
    partnerCommand(k.raw, "availability", { ...input, externalUnitId: unitId }),
    hasCode("UNIT_DENIED"),
  );
  await staffCommand(platform, "key.revoke", { keyId: k.id });
  await assert.rejects(
    partnerCommand(k.raw, "units", {}),
    hasCode("KEY_INVALID"),
  );
});
test("overrides publish manual snapshots; returning requires a newer API observation", async () => {
  const k = await key();
  await staffCommand(platform, "override", {
    unitId: apiUnit,
    action: "start",
    minutes: 10,
    reason: "Test switchover",
  });
  const [u] = await listUnits([apiUnit]);
  await staffCommand(platform, "manual", {
    unitId: apiUnit,
    expectedVersion: u.version,
    ready: 4,
  });
  const before = new Date(Date.now() - 10000).toISOString();
  await partnerCommand(k.raw, "availability", {
    externalUnitId: apiUnit,
    eventId: "a",
    version: 2,
    observedAt: before,
    ready: 1,
  });
  assert.equal((await listUnits([apiUnit]))[0].ready, 4);
  await staffCommand(platform, "override", {
    unitId: apiUnit,
    action: "end",
    reason: "API restored",
  });
  assert.equal((await listUnits([apiUnit]))[0].ready, null);
  await partnerCommand(k.raw, "confirm", {
    externalUnitId: apiUnit,
    eventId: "b",
    version: 2,
    observedAt: new Date().toISOString(),
  });
  assert.equal((await listUnits([apiUnit]))[0].ready, 1);
});
test("only one confirmed hold can reserve the last bed; cancellation restores it", async () => {
  await manual(1);
  const a = await verify("request", { unitId, kind: "family" }),
    b = await verify("request", { unitId, kind: "referral" });
  assert.equal(a.status, "pending");
  const results = await Promise.allSettled(
    [a, b].map((r) =>
      staffCommand(platform, "request.update", {
        id: r.id,
        status: "accepted",
      }),
    ),
  );
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal((await listUnits([unitId]))[0].ready, 0);
  const confirmed = results[0].status === "fulfilled" ? a : b;
  await publicCommand("request.cancel", { token: confirmed.cancelToken });
  assert.equal((await listUnits([unitId]))[0].ready, 1);
});
test("HMS holds need confirmation, are counted once, and accept idempotent acknowledgments", async () => {
  await transact((s) => {
    s.units.find((u) => u.id === apiUnit)!.canReserve = true;
  });
  const k = await key();
  await partnerCommand(k.raw, "availability", {
    externalUnitId: apiUnit,
    eventId: "one",
    version: 2,
    observedAt: new Date().toISOString(),
    ready: 2,
  });
  const request = await verify("request", { unitId: apiUnit, kind: "family" });
  await assert.rejects(
    staffCommand(platform, "request.update", {
      id: request.id,
      status: "accepted",
    }),
    hasCode("HMS_ACK_REQUIRED"),
  );
  const poll = (await partnerCommand(k.raw, "poll", {})) as {
    deliveries: { deliveryId: string }[];
  };
  const ack = {
    deliveryId: poll.deliveries[0].deliveryId,
    status: "accepted",
    reference: "test-remote-lock",
    sourceVersion: 2,
    expiresAt: new Date(Date.now() + 60000).toISOString(),
  };
  const accepted = await partnerCommand(k.raw, "ack", ack);
  assert.deepEqual(await partnerCommand(k.raw, "ack", ack), accepted);
  assert.equal((await listUnits([apiUnit]))[0].ready, 1);
  await partnerCommand(k.raw, "availability", {
    externalUnitId: apiUnit,
    eventId: "two",
    version: 3,
    observedAt: new Date().toISOString(),
    ready: 1,
  });
  assert.equal((await listUnits([apiUnit]))[0].ready, 1);
});
test("forecast zero is explicit and cancelled windows disappear without changing ready beds", async () => {
  const original = (await listUnits([unitId]))[0];
  const input = {
    unitId,
    id: "plan-test",
    version: 1,
    status: "planned",
    estimate: 0,
    startsAt: new Date(Date.now() + 3600000).toISOString(),
    endsAt: new Date(Date.now() + 7200000).toISOString(),
  };
  await staffCommand(platform, "forecast", input);
  let view = (await listUnits([unitId]))[0];
  assert.equal(view.forecasts.find((f) => f.id === input.id)?.estimate, 0);
  assert.equal(view.ready, original.ready);
  await staffCommand(platform, "forecast", {
    ...input,
    version: 2,
    status: "cancelled",
  });
  view = (await listUnits([unitId]))[0];
  assert.equal(
    view.forecasts.some((f) => f.id === input.id),
    false,
  );
});
test("confirmed alerts deliver once across overlapping worker runs and respect unsubscribe", async () => {
  const u = (await listUnits([unitId]))[0];
  const sub = await verify("alert", {
    consent: true,
    area: u.area,
    type: u.type,
  });
  const deliveries: string[] = [];
  const deliver = async (job: { id: string }) => {
    deliveries.push(job.id);
  };
  await Promise.all([workOutbox(deliver), workOutbox(deliver)]);
  await workOutbox(deliver);
  assert.equal(deliveries.length, new Set(deliveries).size);
  assert.ok(deliveries.some((id) => id.startsWith("alert-")));
  await publicCommand("unsubscribe", { token: sub.unsubscribeToken });
  assert.equal((await readStore()).subscriptions[0].active, false);
  assert.ok(
    !JSON.stringify(await listUnits()).includes("fixture@example.invalid"),
  );
});
