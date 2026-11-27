import { DIRECTORY } from "../lib/fixtures";
import type { Observation, State, Unit } from "./types";

export function blankUnit(
  id: string,
  hospitalId: string,
  branchId: string,
): Unit {
  return {
    id,
    hospitalId,
    branchId,
    externalUnitId: id,
    hospitalName: "",
    hospitalNameBn: "",
    branch: "",
    branchBn: "",
    area: "",
    areaBn: "",
    slug: id,
    color: "neutral",
    type: "Adult ICU",
    ownership: "Private",
    emergency: false,
    demo: false,
    approved: false,
    verifiedOn: null,
    installed: null,
    operational: null,
    dailyTariff: null,
    deposit: null,
    phone: null,
    directionsUrl: null,
    inclusions: "",
    extras: "",
    source: "MANUAL",
    apiMinutes: 15,
    manualMinutes: 30,
    version: 0,
    manual: null,
    api: null,
    overrideAt: null,
    overrideUntil: null,
    canReserve: false,
  };
}
export function emptyState(): State {
  return {
    units: [],
    memberships: [],
    audit: [],
    keys: [],
    events: [],
    forecasts: [],
    requests: [],
    holds: [],
    subscriptions: [],
    verifications: [],
    outbox: [],
    reports: [],
    claims: [],
    imports: [],
    seo: [],
    redirects: [],
  };
}
export function demoSeed(now = Date.now()): State {
  const state = emptyState();
  for (const item of DIRECTORY) {
    const observed = now - item.initialAge * 60000;
    const obs: Observation | null =
      item.initialReady === null && item.initialStatus !== "closed"
        ? null
        : {
            ready: item.initialReady ?? 0,
            closed: item.initialStatus === "closed",
            version: 1,
            observedAt: new Date(observed).toISOString(),
            receivedAt: new Date(observed).toISOString(),
            expiresAt: new Date(
              observed + (item.initialMode === "API" ? 15 : 30) * 60000,
            ).toISOString(),
          };
    state.units.push({
      ...blankUnit(item.id, item.hospitalId, item.branchId),
      hospitalName: item.name,
      hospitalNameBn: item.nameBn,
      branch: item.branch,
      branchBn: item.branchBn,
      area: item.area,
      areaBn: item.areaBn,
      type: item.type,
      slug: item.slug,
      color: item.color,
      demo: true,
      approved: true,
      verifiedOn: item.verifiedOn,
      ownership: item.ownership,
      emergency: item.emergency,
      operational: item.capacity,
      installed: item.installed,
      dailyTariff: item.dailyTariff,
      deposit: item.deposit,
      source: item.initialMode,
      manual: item.initialMode === "MANUAL" ? obs : null,
      api: item.initialMode === "API" ? obs : null,
      version: obs ? 1 : 0,
    });
  }
  const first = state.units[0];
  state.memberships.push(
    {
      id: "demo-platform",
      userId: "demo-platform",
      role: "platform_admin",
      hospitalId: null,
      unitIds: [],
      active: true,
      name: "Demo coordinator",
    },
    {
      id: "demo-admin",
      userId: "demo-admin",
      role: "hospital_admin",
      hospitalId: first.hospitalId,
      unitIds: [],
      active: true,
      name: "Demo hospital administrator",
    },
    {
      id: "demo-staff",
      userId: "demo-staff",
      role: "unit_staff",
      hospitalId: first.hospitalId,
      unitIds: [first.id],
      active: true,
      name: "Demo unit reporter",
    },
  );
  for (const unit of state.units.filter((_, i) => i % 4 === 0)) {
    state.forecasts.push({
      id: "forecast-" + unit.id,
      unitId: unit.id,
      version: 1,
      startsAt: new Date(now + 3600000).toISOString(),
      endsAt: new Date(now + 10800000).toISOString(),
      estimate: 1,
      status: "planned",
      source: "MANUAL",
      observedAt: new Date(now).toISOString(),
      validUntil: new Date(now + 10800000).toISOString(),
    });
  }
  return state;
}
