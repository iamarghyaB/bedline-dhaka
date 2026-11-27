import { date, fail, flag, iso, num, str } from "./check";
import { recordAudit } from "./permissions";
import type {
  Data,
  Forecast,
  Mode,
  Observation,
  PublicUnit,
  State,
  Unit,
} from "./types";
export function effectiveMode(unit: Unit, now = Date.now()): Mode {
  return unit.source === "MANUAL_OVERRIDE" &&
    Date.parse(unit.overrideUntil ?? "") <= now
    ? "API"
    : unit.source;
}
export function activeHolds(state: State, unit: Unit, now = Date.now()) {
  return state.holds.filter(
    (h) => h.unitId === unit.id && h.active && Date.parse(h.expiresAt) > now,
  );
}
export function projectUnit(
  state: State,
  unit: Unit,
  now = Date.now(),
): PublicUnit {
  const {
    externalUnitId,
    approved,
    manual,
    api,
    overrideAt,
    overrideUntil,
    apiMinutes,
    manualMinutes,
    reminderEmail,
    ...rest
  } = unit;
  void externalUnitId;
  void approved;
  void apiMinutes;
  void manualMinutes;
  void reminderEmail;
  const source = effectiveMode(unit, now);
  let obs: Observation | null = source === "API" ? api : manual;
  if (
    source === "API" &&
    overrideAt &&
    obs &&
    Date.parse(obs.observedAt) <= Date.parse(overrideAt)
  )
    obs = null;
  const restoreAt = process.env.REQUIRE_VERIFIED_AFTER;
  const restored =
    obs && restoreAt && Date.parse(obs.observedAt) <= Date.parse(restoreAt);
  const deadline = obs
    ? Math.min(
        Date.parse(obs.expiresAt),
        source === "MANUAL_OVERRIDE" ? Date.parse(overrideUntil!) : Infinity,
      )
    : null;
  const fresh =
    deadline !== null && deadline > now && !restored && unit.approved;
  const held = activeHolds(state, unit, now).filter(
    (h) =>
      h.source === "MANUAL" || h.sourceVersion >= (obs?.version ?? Infinity),
  ).length;
  const ready =
    fresh && obs && !obs.closed ? Math.max(0, obs.ready - held) : null;
  const status = !obs
    ? "unreported"
    : !fresh
      ? "stale"
      : obs.closed
        ? "closed"
        : ready === 0
          ? "full"
          : "available";
  return {
    ...rest,
    source,
    ready,
    status,
    verifiedAt: obs?.observedAt ?? null,
    expiresAt: deadline === null ? null : iso(deadline),
    forecasts: state.forecasts.filter(
      (f) =>
        f.unitId === unit.id &&
        f.status === "planned" &&
        Date.parse(f.endsAt) > now &&
        Date.parse(f.validUntil) > now,
    ),
  };
}
export function manualWrite(
  state: State,
  unit: Unit,
  userId: string,
  data: Data,
) {
  if (!unit.approved)
    fail(
      403,
      "UNVERIFIED_UNIT",
      "Verify the unit before publishing availability.",
    );
  if (effectiveMode(unit) === "API")
    fail(
      409,
      "SOURCE_CONFLICT",
      "A manual override is required for an API unit.",
    );
  if (num(data.expectedVersion, "expectedVersion") !== unit.version)
    fail(
      409,
      "VERSION_CONFLICT",
      "Another update was saved. Review the latest count and resubmit.",
      { latest: projectUnit(state, unit) },
    );
  const now = Date.now(),
    held = activeHolds(state, unit, now).length;
  if (unit.operational === null)
    fail(
      409,
      "CAPACITY_UNKNOWN",
      "Verify operational capacity before reporting availability.",
    );
  const unchanged = data.ready === undefined && data.confirm === true;
  if (unchanged && !unit.manual)
    fail(409, "NO_OBSERVATION", "A first observation is required.");
  const raw = unchanged
    ? unit.manual!.ready
    : num(data.ready, "ready", 0, Math.max(0, unit.operational - held)) + held;
  const closed =
    data.closed === undefined
      ? unchanged
        ? unit.manual!.closed
        : false
      : flag(data.closed, "closed");
  if (closed && (raw > 0 || held > 0))
    fail(
      409,
      "CLOSED_WITH_CAPACITY",
      "Resolve holds and report zero ready beds before closing.",
    );
  unit.version++;
  unit.manual = {
    ready: raw,
    closed,
    observedAt: iso(now),
    receivedAt: iso(now),
    expiresAt: iso(now + unit.manualMinutes * 60000),
    version: unit.version,
  };
  recordAudit(state, userId, unit.id, "availability.manual", {
    ready: raw - held,
    closed,
    version: unit.version,
  });
  return projectUnit(state, unit, now);
}
export function switchMode(
  state: State,
  unit: Unit,
  userId: string,
  data: Data,
) {
  const reason = str(data.reason, "reason", 300),
    now = Date.now();
  if (activeHolds(state, unit, now).length)
    fail(
      409,
      "ACTIVE_HOLDS",
      "Resolve active holds before switching reporting sources.",
    );
  if (data.action === "start") {
    if (effectiveMode(unit, now) !== "API")
      fail(
        409,
        "SOURCE_CONFLICT",
        "An override can only start on an API unit.",
      );
    const minutes = num(data.minutes, "minutes", 1, 240);
    unit.source = "MANUAL_OVERRIDE";
    unit.overrideAt = iso(now);
    unit.overrideUntil = iso(now + minutes * 60000);
    unit.manual = null;
  } else if (data.action === "end") {
    if (unit.source !== "MANUAL_OVERRIDE")
      fail(409, "SOURCE_CONFLICT", "No override is active.");
    unit.source = "API";
    unit.overrideUntil = null;
  } else fail(400, "INVALID_ACTION", "Unknown source transition.");
  unit.version++;
  recordAudit(state, userId, unit.id, "source.override." + data.action, {
    reason,
    version: unit.version,
  });
  return projectUnit(state, unit, now);
}
export function putForecast(
  state: State,
  unit: Unit,
  source: "API" | "MANUAL",
  data: Data,
  actor: string,
) {
  const id = str(data.id, "id"),
    version = num(data.version, "version", 1),
    status = data.status ?? "planned",
    now = Date.now();
  const existing = state.forecasts.find((f) => f.id === id);
  if (existing && (existing.unitId !== unit.id || existing.source !== source))
    fail(403, "FORECAST_SCOPE", "This forecast belongs to a different source.");
  if (existing && version <= existing.version)
    fail(409, "FORECAST_VERSION", "A newer forecast version is required.");
  if (!["planned", "cancelled", "fulfilled"].includes(String(status)))
    fail(400, "INVALID_STATUS", "Unknown forecast status.");
  if (!existing && status !== "planned")
    fail(409, "FORECAST_MISSING", "Create a forecast before revising it.");
  const starts = date(data.startsAt ?? existing?.startsAt, "startsAt"),
    ends = date(data.endsAt ?? existing?.endsAt, "endsAt");
  const observed = source === "API" ? date(data.observedAt, "observedAt") : now;
  if (
    observed > now + 60000 ||
    observed < now - 86400000 ||
    ends <= starts ||
    ends > now + 7 * 86400000 ||
    (status === "planned" && ends <= now)
  )
    fail(
      400,
      "INVALID_WINDOW",
      "Review the observation time and future release window.",
    );
  const forecast: Forecast = {
    id,
    unitId: unit.id,
    version,
    source,
    status: status as Forecast["status"],
    startsAt: iso(starts),
    endsAt: iso(ends),
    estimate: num(
      data.estimate ?? existing?.estimate,
      "estimate",
      0,
      unit.operational ?? 0,
    ),
    observedAt: iso(observed),
    validUntil: iso(Math.min(ends, observed + 24 * 3600000)),
  };
  if (existing) Object.assign(existing, forecast);
  else state.forecasts.push(forecast);
  recordAudit(state, actor, unit.id, "forecast." + status, { id, version });
  return forecast;
}
