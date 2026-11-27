import { randomUUID } from "node:crypto";
import {
  activeHolds,
  effectiveMode,
  projectUnit,
  putForecast,
} from "./availability";
import {
  date,
  digest,
  fail,
  flag,
  iso,
  matches,
  num,
  str,
  token,
} from "./check";
import { recordAudit } from "./permissions";
import { activeRequestStatus, enqueueAlerts, transition } from "./referrals";
import { readStore, transact } from "./store";
import type { Data, PartnerKey, State, Unit } from "./types";
const scopes = ["units", "availability", "forecast", "reservations"];
export function issueKey(state: State, unit: Unit, userId: string, data: Data) {
  if (!unit.approved)
    fail(
      409,
      "UNVERIFIED_UNIT",
      "Verify this unit before creating integration credentials.",
    );
  if (
    !Array.isArray(data.scopes) ||
    !data.scopes.length ||
    data.scopes.length > 4 ||
    !data.scopes.every((s) => typeof s === "string" && scopes.includes(s))
  )
    fail(400, "INVALID_SCOPE", "Choose supported partner scopes.");
  const id = randomUUID(),
    prefix = "bl_" + randomUUID().replaceAll("-", "").slice(0, 20),
    secret = prefix + "." + token();
  state.keys.push({
    id,
    hospitalId: unit.hospitalId,
    unitId: unit.id,
    prefix,
    verifier: digest(secret),
    scopes: [...new Set(data.scopes as string[])],
    active: true,
    createdAt: iso(),
  });
  recordAudit(state, userId, unit.id, "key.create", { id, prefix });
  return { id, prefix, key: secret, secret };
}
export function configure(state: State, unit: Unit, userId: string, d: Data) {
  const reason = str(d.reason, "reason", 300);
  if (d.source !== "API" && d.source !== "MANUAL")
    fail(400, "INVALID_SOURCE", "Choose manual or API reporting.");
  if (
    activeHolds(state, unit).length ||
    state.requests.some(
      (r) => r.unitId === unit.id && activeRequestStatus(r) === "pending",
    )
  )
    fail(
      409,
      "ACTIVE_REQUESTS",
      "Reconcile active requests and holds before switching sources.",
    );
  const map = str(d.externalUnitId ?? unit.externalUnitId, "externalUnitId");
  if (
    state.units.some(
      (u) =>
        u.hospitalId === unit.hospitalId &&
        u.id !== unit.id &&
        u.externalUnitId === map,
    )
  )
    fail(409, "DUPLICATE_MAPPING", "This external unit ID is already mapped.");
  if (d.apiMinutes !== undefined)
    unit.apiMinutes = num(d.apiMinutes, "apiMinutes", 1, 60);
  if (d.manualMinutes !== undefined)
    unit.manualMinutes = num(d.manualMinutes, "manualMinutes", 1, 120);
  if (d.canReserve !== undefined)
    unit.canReserve = flag(d.canReserve, "canReserve");
  if (d.reminderEmail !== undefined) {
    const value =
      d.reminderEmail === "" ? "" : str(d.reminderEmail, "reminder email", 254);
    if (value && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value))
      fail(400, "INVALID_CONTACT", "Use a verified staff mailbox.");
    unit.reminderEmail = value;
  }
  if (map !== unit.externalUnitId) {
    for (const key of state.keys.filter((k) => k.unitId === unit.id))
      key.active = false;
    unit.api = null;
    unit.externalUnitId = map;
  } else if (unit.api) unit.api.expiresAt = iso();
  unit.source = d.source;
  unit.manual = null;
  unit.overrideAt = null;
  unit.overrideUntil = null;
  unit.version++;
  recordAudit(state, userId, unit.id, "source.configure", {
    source: unit.source,
    externalUnitId: map,
    reason,
  });
  return { id: unit.id, source: unit.source, externalUnitId: map };
}
function keyFor(keys: PartnerKey[], raw: string) {
  const prefix = raw.split(".")[0],
    key = keys.find((k) => k.prefix === prefix);
  if (!key || !key.active || !matches(raw, key.verifier))
    fail(401, "KEY_INVALID", "The partner credential is invalid or revoked.");
  return key;
}
const hashInput = (op: string, d: Data) =>
  digest(
    JSON.stringify([
      op,
      Object.entries(d).sort(([a], [b]) => a.localeCompare(b)),
    ]),
  );
export async function partnerCommand(raw: string, op: string, d: Data) {
  const preliminary = keyFor((await readStore(["keys"])).keys, raw);
  return transact(
    (state) => {
      const key = keyFor(state.keys, raw),
        unit = state.units.find(
          (u) =>
            u.id === key.unitId &&
            u.approved &&
            u.hospitalId === key.hospitalId,
        );
      if (!unit) fail(403, "UNIT_DENIED", "Unit access was withdrawn.");
      const needed =
        op === "confirm"
          ? "availability"
          : ["ack", "poll"].includes(op)
            ? "reservations"
            : op;
      if (!key.scopes.includes(needed))
        fail(
          403,
          "SCOPE_DENIED",
          "The credential does not grant this operation.",
        );
      if (op === "units")
        return {
          units: [
            {
              id: unit.id,
              externalUnitId: unit.externalUnitId,
              type: unit.type,
              source: effectiveMode(unit),
              version: unit.api?.version ?? 0,
              canReserve: unit.canReserve,
            },
          ],
        };
      if (op === "poll") {
        const pending = state.outbox.filter(
          (j) =>
            j.kind === "partner" &&
            j.unitId === unit.id &&
            j.status === "pending",
        );
        return {
          deliveries: pending
            .flatMap((j) => {
              const r = state.requests.find(
                (r) => r.id === j.payload.requestId,
              );
              if (
                !r ||
                (j.payload.kind === "reserve" &&
                  (activeRequestStatus(r) !== "pending" ||
                    effectiveMode(unit) !== "API" ||
                    !unit.canReserve))
              )
                return [];
              return [
                {
                  deliveryId: j.id,
                  requestId: r.id,
                  kind: j.payload.kind,
                  requestKind: r.kind,
                  expiresAt: r.expiresAt,
                  reference: j.payload.reference ?? null,
                },
              ];
            })
            .slice(0, 30),
        };
      }
      if (op === "ack") {
        const job = state.outbox.find(
          (j) =>
            j.id === d.deliveryId &&
            j.kind === "partner" &&
            j.unitId === unit.id,
        );
        if (!job) fail(404, "DELIVERY_UNKNOWN", "Unknown delivery.");
        const hash = hashInput(op, d);
        if (job.status === "sent") {
          if (job.payload.ackHash !== hash)
            fail(
              409,
              "ACK_CONFLICT",
              "This delivery was already acknowledged differently.",
            );
          return job.payload.result as Data;
        }
        const r = state.requests.find(
          (r) => r.id === job.payload.requestId && r.unitId === unit.id,
        );
        if (!r) fail(404, "REQUEST_UNKNOWN", "Unknown request.");
        if (d.status !== "accepted" && d.status !== "declined")
          fail(400, "INVALID_STATUS", "Select a supported acknowledgment.");
        if (job.payload.kind === "release" && d.status !== "accepted")
          fail(409, "RELEASE_PENDING", "The remote release must be confirmed.");
        const result =
          job.payload.kind === "release"
            ? { id: r.id, status: "released" }
            : transition(state, r, unit, d.status, key.id, d);
        job.status = "sent";
        job.payload = { ...job.payload, ackHash: hash, result };
        return result;
      }
      if (str(d.externalUnitId, "externalUnitId") !== unit.externalUnitId)
        fail(403, "UNIT_DENIED", "This credential cannot update that mapping.");
      if (unit.source === "MANUAL")
        fail(409, "SOURCE_CONFLICT", "This unit uses manual reporting.");
      const eventId = str(d.eventId, "eventId"),
        hash = hashInput(op, d),
        version = num(d.version, "version", 1);
      const existing = state.events.find(
        (e) => e.unitId === unit.id && e.eventId === eventId,
      );
      if (existing) {
        if (existing.hash !== hash)
          fail(
            409,
            "EVENT_CONFLICT",
            "This event ID already has a different payload.",
          );
        return existing.result;
      }
      const now = Date.now(),
        observed = date(d.observedAt, "observedAt");
      if (observed > now + 60000 || observed < now - 86400000)
        fail(
          400,
          "OBSERVATION_SKEW",
          "The observation time is outside the accepted window.",
        );
      let result: Data;
      if (op === "forecast") {
        const forecast = putForecast(state, unit, "API", d, key.id);
        result = { id: forecast.id, status: forecast.status, version };
      } else {
        if (op !== "availability" && op !== "confirm")
          fail(404, "UNKNOWN_OPERATION", "Unknown partner operation.");
        const last = unit.api;
        if (
          op === "confirm" &&
          (!last ||
            last.version !== version ||
            observed <= Date.parse(last.observedAt))
        )
          fail(
            409,
            "CONFIRM_CONFLICT",
            "Confirm the current source version with a newer observation.",
          );
        if (
          op === "availability" &&
          last &&
          (version <= last.version || observed < Date.parse(last.observedAt))
        )
          fail(
            409,
            "SOURCE_VERSION",
            "A newer source version and observation are required.",
          );
        if (unit.operational === null)
          fail(
            409,
            "CAPACITY_UNKNOWN",
            "Verify operational capacity before reporting.",
          );
        const ready =
          op === "confirm"
            ? last!.ready
            : num(d.ready, "ready", 0, unit.operational);
        const closed =
          op === "confirm"
            ? last!.closed
            : d.closed === undefined
              ? false
              : flag(d.closed, "closed");
        if (closed && ready !== 0)
          fail(
            400,
            "INVALID_COUNT",
            "A closed unit must have zero ready beds.",
          );
        unit.api = {
          ready,
          closed,
          version,
          observedAt: iso(Math.min(observed, now)),
          receivedAt: iso(now),
          expiresAt: iso(Math.min(observed, now) + unit.apiMinutes * 60000),
        };
        if (effectiveMode(unit, now) === "API") unit.version++;
        recordAudit(state, key.id, unit.id, "api." + op, { eventId, version });
        enqueueAlerts(state, unit);
        result = {
          accepted: true,
          published:
            effectiveMode(unit, now) === "API" &&
            projectUnit(state, unit, now).status !== "stale",
          version,
          eventId,
        };
      }
      state.events.push({
        id: randomUUID(),
        unitId: unit.id,
        eventId,
        version,
        kind: op,
        hash,
        result,
        receivedAt: iso(),
        source: unit.externalUnitId,
      });
      return result;
    },
    {
      unitId: preliminary.unitId,
      collections: [
        "units",
        "keys",
        "events",
        "audit",
        "forecasts",
        "requests",
        "holds",
        "outbox",
        "subscriptions",
      ],
    },
  );
}
