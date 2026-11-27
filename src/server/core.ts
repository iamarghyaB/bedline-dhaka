import { adminCommand } from "./admin";
import {
  activeHolds,
  effectiveMode,
  manualWrite,
  projectUnit,
  putForecast,
  switchMode,
} from "./availability";
import { fail, flag, iso, num, str } from "./check";
import { configure, issueKey } from "./partner";
import { authorize, recordAudit } from "./permissions";
import { activeRequestStatus, enqueueAlerts, transition } from "./referrals";
import { isDemo, publicStore, readStore, transact } from "./store";
import type { Data, PublicUnit, State, Unit } from "./types";
export { partnerCommand } from "./partner";
export { publicCommand } from "./referrals";
export { workOutbox } from "./worker";
export { DomainError } from "./types";
export async function listUnits(
  ids?: string[],
  page?: { after?: string; limit: number },
): Promise<PublicUnit[]> {
  if (
    ids &&
    (ids.length > 200 ||
      ids.some((id) => typeof id !== "string" || id.length > 128))
  )
    fail(400, "INVALID_UNITS", "Too many unit identifiers.");
  if (page) num(page.limit, "limit", 1, 200);
  const state = await publicStore(ids, page),
    now = Date.now();
  return state.units
    .filter(
      (u) =>
        u.approved &&
        (isDemo() || !u.demo) &&
        (!ids || ids.includes(u.id)) &&
        (!page?.after || u.id > page.after),
    )
    .sort((a, b) => a.id.localeCompare(b.id))
    .slice(0, page?.limit ?? 200)
    .map((u) => projectUnit(state, u, now));
}
export async function portal(userId: string) {
  const state = await readStore([
    "memberships",
    "units",
    "holds",
    "forecasts",
    "requests",
    "keys",
    "audit",
    "reports",
    "claims",
    "imports",
    "seo",
    "outbox",
  ]);
  const member = authorize(state, userId),
    platform = member.role === "platform_admin",
    admin = member.role !== "unit_staff";
  const units = state.units.filter(
    (u) =>
      platform ||
      (u.hospitalId === member.hospitalId &&
        (admin || member.unitIds.includes(u.id))),
  );
  const ids = new Set(units.map((u) => u.id)),
    now = Date.now();
  return {
    member,
    units: units.map((u) => {
      const p = projectUnit(state, u, now),
        obs = effectiveMode(u, now) === "API" ? u.api : u.manual;
      const held = activeHolds(state, u, now).filter(
        (h) =>
          h.source === "MANUAL" ||
          h.sourceVersion >= (obs?.version ?? Infinity),
      ).length;
      return {
        ...p,
        approved: u.approved,
        externalUnitId: u.externalUnitId,
        overrideUntil: u.overrideUntil,
        apiMinutes: u.apiMinutes,
        manualMinutes: u.manualMinutes,
        reportedReady: obs ? Math.max(0, obs.ready - held) : null,
      };
    }),
    requests: state.requests
      .filter((r) => ids.has(r.unitId))
      .slice(-200)
      .reverse()
      .map((r) => ({
        id: r.id,
        unitId: r.unitId,
        kind: r.kind,
        contact: r.contact,
        createdAt: r.createdAt,
        expiresAt: r.expiresAt,
        status: activeRequestStatus(r, now),
      })),
    keys: admin
      ? state.keys
          .filter((k) => ids.has(k.unitId))
          .map(({ verifier, ...key }) => {
            void verifier;
            return key;
          })
      : [],
    audit: state.audit
      .filter(
        (a) =>
          platform ||
          (a.unitId !== null && ids.has(a.unitId)) ||
          (admin && a.hospitalId === member.hospitalId),
      )
      .slice(-200)
      .reverse(),
    staff: admin
      ? state.memberships.filter(
          (m) => platform || m.hospitalId === member.hospitalId,
        )
      : [],
    reports: state.reports
      .filter((r) => ids.has(r.unitId))
      .slice(-200)
      .reverse(),
    claims: platform ? state.claims.slice(-100).reverse() : [],
    imports: platform ? state.imports.slice(-50).reverse() : [],
    seo: platform ? state.seo : [],
    failedDeliveries: platform
      ? state.outbox
          .filter((j) => j.status === "failed")
          .slice(-100)
          .map(({ id, kind, attempts, status, createdAt }) => ({
            id,
            kind,
            attempts,
            status,
            createdAt,
          }))
      : [],
  };
}
function updateDirectory(s: State, unit: Unit, actor: string, d: Data) {
  const verifiedAt = iso();
  unit.fieldVerification ??= {};
  for (const key of [
    "hospitalName",
    "hospitalNameBn",
    "branch",
    "branchBn",
    "area",
    "areaBn",
    "inclusions",
    "extras",
  ] as const) {
    if (d[key] !== undefined)
      unit[key] =
        d[key] === "" && ["inclusions", "extras"].includes(key)
          ? ""
          : str(d[key], key, 240);
  }
  for (const key of [
    "dailyTariff",
    "deposit",
    "installed",
    "operational",
  ] as const)
    if (d[key] !== undefined)
      unit[key] = d[key] === null ? null : num(d[key], key, 0, 10000000);
  if (
    unit.installed !== null &&
    unit.operational !== null &&
    unit.operational > unit.installed
  )
    fail(
      400,
      "INVALID_CAPACITY",
      "Operational capacity exceeds installed capacity.",
    );
  if (
    unit.operational !== null &&
    activeHolds(s, unit).length > unit.operational
  )
    fail(409, "ACTIVE_HOLDS", "Resolve active holds before reducing capacity.");
  if (d.operational !== undefined) {
    if (
      unit.manual &&
      (unit.operational === null || unit.manual.ready > unit.operational)
    )
      unit.manual = null;
    if (
      unit.api &&
      (unit.operational === null || unit.api.ready > unit.operational)
    ) {
      unit.api.ready = 0;
      unit.api.expiresAt = iso();
    }
  }
  if (d.phone !== undefined) {
    if (
      d.phone !== null &&
      d.phone !== "" &&
      !/^\+[1-9]\d{7,14}$/.test(String(d.phone))
    )
      fail(400, "INVALID_PHONE", "Use a verified international phone number.");
    unit.phone = d.phone ? String(d.phone) : null;
  }
  if (d.directionsUrl !== undefined) {
    if (d.directionsUrl === null || d.directionsUrl === "")
      unit.directionsUrl = null;
    else {
      const raw = str(d.directionsUrl, "directions URL", 500);
      let url: URL;
      try {
        url = new URL(raw);
      } catch {
        fail(400, "INVALID_DIRECTIONS", "Use an approved HTTPS map URL.");
      }
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        ![
          "maps.google.com",
          "www.google.com",
          "maps.app.goo.gl",
          "www.openstreetmap.org",
          "openstreetmap.org",
        ].includes(url.hostname)
      )
        fail(400, "INVALID_DIRECTIONS", "Use an approved HTTPS map URL.");
      unit.directionsUrl = url.href;
    }
  }
  if (d.ownership !== undefined) {
    if (!["Private", "Public", "Nonprofit"].includes(String(d.ownership)))
      fail(400, "INVALID_OWNERSHIP", "Unknown ownership.");
    unit.ownership = d.ownership as Unit["ownership"];
  }
  if (d.emergency !== undefined)
    unit.emergency = flag(d.emergency, "emergency");
  if (d.canReserve !== undefined)
    unit.canReserve = flag(d.canReserve, "canReserve");
  for (const field of Object.keys(d).filter((k) => k !== "unitId"))
    unit.fieldVerification[field] = {
      source: "Authorized hospital staff",
      verifiedAt,
    };
  unit.verifiedOn = verifiedAt;
  unit.version++;
  recordAudit(s, actor, unit.id, "directory.update", {
    fields: Object.keys(d).filter((k) => k !== "unitId"),
  });
  return { id: unit.id, version: unit.version };
}
function editMember(s: State, actor: string, d: Data) {
  const manager = authorize(s, actor, undefined, true),
    target = s.memberships.find((m) => m.userId === d.userId);
  if (
    !target ||
    target.role === "platform_admin" ||
    target.userId === actor ||
    (manager.role !== "platform_admin" &&
      target.hospitalId !== manager.hospitalId)
  )
    fail(403, "MEMBERSHIP_DENIED", "This membership cannot be changed here.");
  if (
    !["unit_staff", "hospital_admin"].includes(String(d.role)) ||
    !Array.isArray(d.unitIds) ||
    d.unitIds.length > 100
  )
    fail(400, "INVALID_ROLE", "Choose a supported role and assignments.");
  const ids = d.unitIds.map((v) => str(v, "unit ID"));
  if (
    ids.some(
      (id) =>
        !s.units.some((u) => u.id === id && u.hospitalId === target.hospitalId),
    ) ||
    (d.role === "unit_staff" && !ids.length && d.active !== false)
  )
    fail(403, "ASSIGNMENT_DENIED", "Choose units belonging to this hospital.");
  target.role = d.role as typeof target.role;
  target.unitIds = target.role === "hospital_admin" ? [] : [...new Set(ids)];
  target.active = flag(d.active, "active");
  recordAudit(s, actor, ids[0] ?? null, "staff.save", {
    membershipId: target.id,
    active: target.active,
    role: target.role,
  });
  return { id: target.id, active: target.active };
}
export async function staffCommand(userId: string, op: string, d: Data) {
  if (!userId) fail(401, "SIGN_IN_REQUIRED", "Sign in to the staff portal.");
  const unitOps = [
    "manual",
    "override",
    "forecast",
    "key.create",
    "source.configure",
    "directory.update",
  ];
  const scoped = op === "manual" || op === "forecast";
  return transact(
    (s) => {
      if (unitOps.includes(op)) {
        const id = str(d.unitId, "unitId");
        authorize(s, userId, id, !scoped);
        const unit = s.units.find((u) => u.id === id)!;
        if (op === "manual") {
          const result = manualWrite(s, unit, userId, d);
          enqueueAlerts(s, unit);
          return result;
        }
        if (op === "override") return switchMode(s, unit, userId, d);
        if (op === "forecast") {
          if (!unit.approved || effectiveMode(unit) === "API")
            fail(
              409,
              "SOURCE_CONFLICT",
              "An approved manual reporting source is required.",
            );
          return putForecast(s, unit, "MANUAL", d, userId);
        }
        if (op === "key.create") return issueKey(s, unit, userId, d);
        if (op === "source.configure") return configure(s, unit, userId, d);
        return updateDirectory(s, unit, userId, d);
      }
      if (op === "key.revoke") {
        const key = s.keys.find((k) => k.id === d.keyId);
        if (!key) fail(404, "KEY_UNKNOWN", "Unknown integration credential.");
        authorize(s, userId, key.unitId, true);
        key.active = false;
        recordAudit(s, userId, key.unitId, op, { keyId: key.id });
        return { id: key.id, active: false };
      }
      if (op === "request.update") {
        const req = s.requests.find((r) => r.id === d.id);
        if (!req) fail(404, "REQUEST_UNKNOWN", "Unknown request.");
        authorize(s, userId, req.unitId);
        return transition(
          s,
          req,
          s.units.find((u) => u.id === req.unitId)!,
          d.status,
          userId,
        );
      }
      if (op === "staff.save") return editMember(s, userId, d);
      return adminCommand(s, userId, op, d);
    },
    scoped
      ? {
          unitId: str(d.unitId, "unitId"),
          collections: [
            "units",
            "memberships",
            "audit",
            "forecasts",
            "holds",
            "outbox",
            "subscriptions",
          ],
        }
      : undefined,
  );
}
