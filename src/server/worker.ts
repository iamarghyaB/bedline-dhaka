import { randomUUID } from "node:crypto";
import { effectiveMode, projectUnit } from "./availability";
import { iso } from "./check";
import { activeRequestStatus, feature, queue } from "./referrals";
import { transact } from "./store";
import type { Outbox, State } from "./types";

function cleanup(state: State, now: number) {
  for (const r of state.requests
    .filter(
      (r) =>
        r.status !== "expired" && activeRequestStatus(r, now) === "expired",
    )
    .slice(0, 100))
    r.status = "expired";
  for (const h of state.holds
    .filter((h) => h.active && Date.parse(h.expiresAt) <= now)
    .slice(0, 100))
    h.active = false;
  for (const s of state.subscriptions
    .filter((s) => s.active && Date.parse(s.expiresAt) <= now)
    .slice(0, 100))
    s.active = false;
  for (const v of state.verifications
    .filter((v) => !v.usedAt && Date.parse(v.expiresAt) <= now)
    .slice(0, 100)) {
    v.intent = {};
    v.usedAt = iso(now);
  }
  const old = now - 30 * 86400000;
  for (const r of state.requests
    .filter((r) => r.contact && Date.parse(r.expiresAt) < old)
    .slice(0, 100)) {
    r.contact = "";
    r.cancelHash = "";
  }
  for (const s of state.subscriptions
    .filter((s) => !s.active && s.contact && Date.parse(s.expiresAt) < old)
    .slice(0, 100)) {
    s.contact = "";
    s.manageToken = "";
    s.unsubscribeHash = "";
  }
  for (const j of state.outbox
    .filter(
      (j) => j.payload.contact && Date.parse(j.createdAt) < now - 86400000,
    )
    .slice(0, 100)) {
    delete j.payload.contact;
    delete j.payload.url;
  }
  for (const unit of state.units
    .filter(
      (u) => u.approved && u.reminderEmail && effectiveMode(u, now) !== "API",
    )
    .slice(0, 100)) {
    if (projectUnit(state, unit, now).status === "stale") {
      const shift = Math.floor((now + 6 * 3600000) / (8 * 3600000));
      queue(state, "reminder-" + unit.id + "-" + shift, "reminder", unit.id, {
        contact: unit.reminderEmail,
        locale: "en",
      });
    }
  }
}
function eligible(state: State, job: Outbox, now: number) {
  if (Date.parse(job.createdAt) <= now - 86400000) return false;
  if (job.kind === "verification") {
    const v = state.verifications.find(
      (v) => v.id === job.payload.verificationId,
    );
    return !!v && !v.usedAt && Date.parse(v.expiresAt) > now;
  }
  if (job.kind === "alert") {
    const sub = state.subscriptions.find(
      (s) => s.id === job.payload.subscriptionId,
    );
    const unit = state.units.find((u) => u.id === job.unitId && u.approved);
    if (
      !feature("ALERTS_ENABLED") ||
      !sub?.active ||
      Date.parse(sub.expiresAt) <= now ||
      !unit
    )
      return false;
    const current = projectUnit(state, unit, now);
    if (current.status !== "available") return false;
    // A retry uses the exact original message for provider idempotency.
    return (
      job.payload.ready === current.ready &&
      Date.parse(String(job.payload.validUntil)) > now
    );
  }
  if (job.kind === "reminder") {
    const unit = state.units.find((u) => u.id === job.unitId && u.approved);
    return (
      !!unit &&
      unit.reminderEmail === job.payload.contact &&
      projectUnit(state, unit, now).status === "stale"
    );
  }
  return job.kind === "staff_invite";
}
export async function workOutbox(
  deliver: (job: Outbox) => Promise<void>,
  limit = 20,
) {
  const now = Date.now(),
    max = Math.min(Math.max(1, limit), 30);
  const jobs = await transact((s) => {
    cleanup(s, now);
    const selected: Outbox[] = [];
    const due = s.outbox
      .filter(
        (j) =>
          j.kind !== "partner" &&
          ["pending", "leased"].includes(j.status) &&
          Date.parse(j.nextAt) <= now,
      )
      .sort((a, b) => a.nextAt.localeCompare(b.nextAt))
      .slice(0, max);
    for (const job of due) {
      if (!eligible(s, job, now)) {
        job.status = "cancelled";
        continue;
      }
      job.status = "leased";
      job.leaseToken = randomUUID();
      job.attempts++;
      job.nextAt = iso(now + 3 * 60000);
      selected.push(structuredClone(job));
    }
    return selected;
  });
  let sent = 0,
    failed = 0;
  for (const job of jobs) {
    let success = false;
    try {
      const valid = await transact((s) => {
        const current = s.outbox.find((j) => j.id === job.id);
        if (!current || current.leaseToken !== job.leaseToken) return false;
        if (!eligible(s, current, Date.now())) {
          current.status = "cancelled";
          delete current.leaseToken;
          return false;
        }
        return true;
      });
      if (!valid) continue;
      await deliver(job);
      success = true;
    } catch {
      /* Keep provider or recipient data out of operational logs. */
    }
    await transact((s) => {
      const current = s.outbox.find((j) => j.id === job.id);
      if (!current || current.leaseToken !== job.leaseToken) return;
      delete current.leaseToken;
      current.status = success
        ? "sent"
        : current.attempts >= 5
          ? "failed"
          : "pending";
      if (!success)
        current.nextAt = iso(
          Date.now() + Math.min(60, 2 ** current.attempts) * 60000,
        );
    });
    if (success) sent++;
    else failed++;
  }
  return { processed: jobs.length, sent, failed };
}
