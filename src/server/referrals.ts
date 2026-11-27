import { randomUUID } from "node:crypto";
import { date, digest, fail, iso, matches, num, str, token } from "./check";
import { effectiveMode, projectUnit } from "./availability";
import { recordAudit } from "./permissions";
import { isDemo, transact } from "./store";
import type { BedRequest, Data, Outbox, State, Unit } from "./types";
export const feature = (name: string) =>
  process.env[name] === "true" || (isDemo() && process.env[name] !== "false");
export function queue(
  state: State,
  id: string,
  kind: Outbox["kind"],
  unitId: string | null,
  payload: Data,
) {
  if (!state.outbox.some((job) => job.id === id))
    state.outbox.push({
      id,
      kind,
      unitId,
      payload,
      attempts: 0,
      status: "pending",
      createdAt: iso(),
      nextAt: iso(),
    });
}
export function activeRequestStatus(request: BedRequest, now = Date.now()) {
  return ["accepted", "pending"].includes(request.status) &&
    Date.parse(request.expiresAt) <= now
    ? "expired"
    : request.status;
}
export function enqueueAlerts(state: State, unit: Unit) {
  if (!feature("ALERTS_ENABLED")) return;
  const view = projectUnit(state, unit);
  if (view.status !== "available") return;
  for (const sub of state.subscriptions) {
    if (
      !sub.active ||
      Date.parse(sub.expiresAt) <= Date.now() ||
      !["", "all", "All", unit.area].includes(sub.area) ||
      !["", "all", "All", unit.type].includes(sub.type)
    )
      continue;
    if (
      state.outbox.some(
        (j) =>
          j.kind === "alert" &&
          j.payload.subscriptionId === sub.id &&
          j.unitId === unit.id &&
          Date.parse(j.createdAt) > Date.now() - 3600000 &&
          j.status !== "cancelled",
      )
    )
      continue;
    queue(
      state,
      "alert-" + sub.id + "-" + unit.id + "-" + unit.version,
      "alert",
      unit.id,
      {
        subscriptionId: sub.id,
        contact: sub.contact,
        locale: sub.locale,
        unitName: sub.locale === "bn" ? unit.hospitalNameBn : unit.hospitalName,
        ready: view.ready,
        validUntil: view.expiresAt,
        url: "/verify?action=unsubscribe&token=" + sub.manageToken,
      },
    );
  }
}
function accept(state: State, req: BedRequest, unit: Unit, ack?: Data) {
  if (!feature("BED_REQUESTS_ENABLED"))
    fail(503, "REQUESTS_DISABLED", "Bed requests are unavailable.");
  if (projectUnit(state, unit).status !== "available")
    fail(409, "NO_READY_BED", "A fresh admission-ready bed is required.");
  const mode = effectiveMode(unit),
    now = Date.now();
  if ((mode === "API") !== Boolean(ack) || (mode === "API" && !unit.canReserve))
    fail(
      409,
      "HMS_ACK_REQUIRED",
      "This source requires reservation confirmation from its hospital system.",
    );
  const expires = ack ? date(ack.expiresAt, "expiresAt") : now + 10 * 60000;
  if (expires <= now || expires > now + 30 * 60000)
    fail(
      400,
      "INVALID_EXPIRY",
      "The reservation must expire within 30 minutes.",
    );
  const reference = ack ? str(ack.reference, "reference") : null;
  const baseline = ack ? num(ack.sourceVersion, "sourceVersion") : unit.version;
  if (ack && baseline !== unit.api?.version)
    fail(409, "BASELINE_CONFLICT", "Use the current verified source version.");
  if (
    reference &&
    state.holds.some((h) => h.unitId === unit.id && h.reference === reference)
  )
    fail(
      409,
      "REFERENCE_REUSED",
      "The reservation reference is already in use.",
    );
  req.status = "accepted";
  req.expiresAt = iso(expires);
  if (reference) req.partnerReference = reference;
  state.holds.push({
    id: randomUUID(),
    requestId: req.id,
    unitId: unit.id,
    source: ack ? "API" : "MANUAL",
    reference,
    sourceVersion: baseline,
    expiresAt: req.expiresAt,
    active: true,
  });
  unit.version++;
}
export function transition(
  state: State,
  req: BedRequest,
  unit: Unit,
  status: unknown,
  actor: string,
  ack?: Data,
) {
  const current = activeRequestStatus(req);
  if (current === "pending" && status === "accepted")
    accept(state, req, unit, ack);
  else if (
    (current === "pending" &&
      ["declined", "cancelled"].includes(String(status))) ||
    (current === "accepted" &&
      ["completed", "cancelled"].includes(String(status)))
  ) {
    const hold = state.holds.find((h) => h.requestId === req.id && h.active);
    if (hold) {
      if (hold.source === "MANUAL" && status === "completed" && unit.manual)
        unit.manual.ready = Math.max(0, unit.manual.ready - 1);
      if (hold.source === "API") {
        // Keep remote occupancy authoritative until the vendor's next verified observation.
        if (unit.api) unit.api.expiresAt = iso();
        queue(state, "release-" + req.id, "partner", unit.id, {
          requestId: req.id,
          kind: "release",
          reference: hold.reference,
        });
      }
      hold.active = false;
      unit.version++;
    }
    req.status = status as BedRequest["status"];
  } else
    fail(
      409,
      "REQUEST_CONFLICT",
      "The request no longer permits this transition.",
    );
  recordAudit(state, actor, unit.id, "request." + req.status, {
    requestId: req.id,
  });
  return { id: req.id, status: req.status, expiresAt: req.expiresAt };
}
function published(state: State, id: unknown) {
  const unit = state.units.find(
    (u) => u.id === id && u.approved && (isDemo() || !u.demo),
  );
  if (!unit) fail(404, "UNIT_UNKNOWN", "Unknown hospital unit.");
  return unit;
}
function checkIntent(state: State, kind: "request" | "alert", intent: Data) {
  if (!feature(kind === "request" ? "BED_REQUESTS_ENABLED" : "ALERTS_ENABLED"))
    fail(503, "FEATURE_DISABLED", "This service is currently disabled.");
  const email = str(intent.email, "email", 254).toLowerCase();
  if (
    !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) ||
    !["bn", "en"].includes(String(intent.locale))
  )
    fail(
      400,
      "INVALID_CONTACT",
      "Provide an email address and supported language.",
    );
  if (kind === "request") {
    const unit = published(state, intent.unitId);
    if (!["family", "referral"].includes(String(intent.kind)))
      fail(400, "INVALID_REQUEST", "Unknown request type.");
    if (
      projectUnit(state, unit).status !== "available" ||
      (effectiveMode(unit) === "API" && !unit.canReserve)
    )
      fail(
        409,
        "REQUEST_UNAVAILABLE",
        "Contact the admission desk to confirm availability.",
      );
  } else {
    if (intent.consent !== true)
      fail(400, "CONSENT_REQUIRED", "Consent is required.");
    str(intent.area, "area", 128);
    str(intent.type, "type", 40);
  }
  return email;
}
export async function publicCommand(op: string, d: Data) {
  return transact((state) => {
    const id = randomUUID(),
      now = Date.now();
    if (op === "verify.start") {
      if (
        !["request", "alert"].includes(String(d.kind)) ||
        !d.intent ||
        typeof d.intent !== "object" ||
        Array.isArray(d.intent)
      )
        fail(400, "INVALID_INPUT", "Invalid verification intent.");
      const intent = d.intent as Data,
        kind = d.kind as "request" | "alert",
        email = checkIntent(state, kind, intent),
        secret = token();
      state.verifications.push({
        id,
        kind,
        intent: { ...intent, email },
        tokenHash: digest(secret),
        usedAt: null,
        expiresAt: iso(now + 15 * 60000),
      });
      const url = "/verify?token=" + secret;
      queue(state, "verify-" + id, "verification", null, {
        contact: email,
        locale: intent.locale,
        url,
        verificationId: id,
      });
      return {
        pendingVerification: true,
        ...(isDemo() ? { demoVerificationUrl: url } : {}),
      };
    }
    if (op === "verify.finish") {
      const secret = str(d.token, "token"),
        v = state.verifications.find((v) => matches(secret, v.tokenHash));
      if (!v || v.usedAt || Date.parse(v.expiresAt) <= now)
        fail(
          400,
          "VERIFICATION_EXPIRED",
          "This verification link has expired or was used.",
        );
      const intent = v.intent,
        contact = checkIntent(state, v.kind, intent),
        manage = token(),
        locale = intent.locale as "en" | "bn";
      v.usedAt = iso();
      v.intent = {};
      if (v.kind === "alert") {
        const existing = state.subscriptions.find(
          (s) =>
            s.contact === contact &&
            s.type === intent.type &&
            s.area === intent.area &&
            s.active,
        );
        if (existing) existing.active = false;
        state.subscriptions.push({
          id,
          contact,
          locale,
          type: String(intent.type),
          area: String(intent.area),
          active: true,
          consentAt: iso(),
          verifiedAt: iso(),
          expiresAt: iso(now + 7 * 86400000),
          unsubscribeHash: digest(manage),
          manageToken: manage,
        });
        for (const unit of state.units.filter((u) => u.approved))
          enqueueAlerts(state, unit);
        return { id, status: "subscribed", unsubscribeToken: manage };
      }
      const unit = published(state, intent.unitId);
      const request: BedRequest = {
        id,
        unitId: unit.id,
        kind: intent.kind as BedRequest["kind"],
        contact,
        locale,
        status: "pending",
        verifiedAt: iso(),
        createdAt: iso(),
        expiresAt: iso(now + 30 * 60000),
        cancelHash: digest(manage),
      };
      state.requests.push(request);
      if (effectiveMode(unit) === "API")
        queue(state, "reserve-" + id, "partner", unit.id, {
          requestId: id,
          kind: "reserve",
        });
      recordAudit(state, "verified-contact", unit.id, "request.created", {
        requestId: id,
      });
      return { id, status: "pending", cancelToken: manage };
    }
    if (op === "unsubscribe") {
      const supplied = str(d.token, "token"),
        record = state.subscriptions.find((s) =>
          matches(supplied, s.unsubscribeHash),
        );
      if (!record) fail(404, "LINK_UNKNOWN", "Unknown subscription link.");
      record.active = false;
      return { status: "unsubscribed" };
    }
    if (op === "request.cancel") {
      const supplied = str(d.token, "token"),
        record = state.requests.find((r) => matches(supplied, r.cancelHash));
      if (!record) fail(404, "LINK_UNKNOWN", "Unknown cancellation link.");
      return transition(
        state,
        record,
        published(state, record.unitId),
        "cancelled",
        "verified-contact",
      );
    }
    if (op === "report") {
      const unit = published(state, d.unitId);
      if (
        !["wrong_number", "wrong_price", "availability", "other"].includes(
          String(d.category),
        )
      )
        fail(400, "INVALID_CATEGORY", "Choose a valid report type.");
      state.reports.push({
        id,
        unitId: unit.id,
        category: String(d.category),
        message: d.message ? str(d.message, "message", 250) : "",
        status: "pending",
        createdAt: iso(),
      });
      return { id, status: "received" };
    }
    return fail(404, "UNKNOWN_ACTION", "Unknown request.");
  });
}
