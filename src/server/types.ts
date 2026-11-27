export type Data = Record<string, unknown>;
export type UnitType =
  | "Adult ICU"
  | "NICU"
  | "PICU"
  | "CCU"
  | "HDU"
  | "Ward"
  | "Cabin";
export type Mode = "MANUAL" | "API" | "MANUAL_OVERRIDE";
export type Role = "platform_admin" | "hospital_admin" | "unit_staff";
export type Status = "available" | "full" | "stale" | "unreported" | "closed";
export interface Observation {
  ready: number;
  closed: boolean;
  observedAt: string;
  receivedAt: string;
  expiresAt: string;
  version: number;
}
export interface Unit {
  id: string;
  hospitalId: string;
  branchId: string;
  externalUnitId: string;
  hospitalName: string;
  hospitalNameBn: string;
  branch: string;
  branchBn: string;
  area: string;
  areaBn: string;
  type: UnitType;
  ownership: "Public" | "Private" | "Nonprofit";
  emergency: boolean;
  slug: string;
  color: string;
  demo: boolean;
  approved: boolean;
  verifiedOn: string | null;
  installed: number | null;
  operational: number | null;
  dailyTariff: number | null;
  deposit: number | null;
  phone: string | null;
  directionsUrl: string | null;
  inclusions: string;
  extras: string;
  source: Mode;
  apiMinutes: number;
  manualMinutes: number;
  version: number;
  manual: Observation | null;
  api: Observation | null;
  overrideAt: string | null;
  overrideUntil: string | null;
  canReserve: boolean;
  reminderEmail?: string;
  fieldVerification?: Record<string, { source: string; verifiedAt: string }>;
}
export interface Forecast {
  id: string;
  unitId: string;
  version: number;
  startsAt: string;
  endsAt: string;
  estimate: number;
  status: "planned" | "cancelled" | "fulfilled";
  source: "API" | "MANUAL";
  observedAt: string;
  validUntil: string;
}
export interface PublicUnit
  extends Omit<
    Unit,
    | "externalUnitId"
    | "approved"
    | "apiMinutes"
    | "manualMinutes"
    | "manual"
    | "api"
    | "overrideAt"
    | "overrideUntil"
    | "reminderEmail"
  > {
  ready: number | null;
  status: Status;
  verifiedAt: string | null;
  expiresAt: string | null;
  forecasts: Forecast[];
}
export interface Membership {
  id: string;
  userId: string;
  role: Role;
  hospitalId: string | null;
  unitIds: string[];
  active: boolean;
  name?: string;
}
export interface Audit {
  id: string;
  actor: string;
  unitId: string | null;
  action: string;
  details: Data;
  at: string;
  hospitalId: string | null;
}
export interface PartnerKey {
  id: string;
  hospitalId: string;
  unitId: string;
  prefix: string;
  verifier: string;
  scopes: string[];
  active: boolean;
  createdAt: string;
}
export interface Incoming {
  id: string;
  unitId: string;
  eventId: string;
  version: number;
  kind: string;
  hash: string;
  result: Data;
  receivedAt: string;
  source: string;
}
export type RequestStatus =
  | "pending"
  | "accepted"
  | "declined"
  | "expired"
  | "cancelled"
  | "completed";
export interface BedRequest {
  id: string;
  unitId: string;
  kind: "family" | "referral";
  contact: string;
  verifiedAt: string;
  locale: "en" | "bn";
  status: RequestStatus;
  createdAt: string;
  expiresAt: string;
  cancelHash: string;
  partnerReference?: string;
}
export interface Hold {
  id: string;
  unitId: string;
  requestId: string;
  source: "MANUAL" | "API";
  expiresAt: string;
  active: boolean;
  reference: string | null;
  sourceVersion: number;
}
export interface Subscription {
  id: string;
  contact: string;
  area: string;
  type: string;
  locale: "bn" | "en";
  consentAt: string;
  verifiedAt: string;
  expiresAt: string;
  active: boolean;
  unsubscribeHash: string;
  manageToken: string;
}
export interface Verification {
  id: string;
  tokenHash: string;
  kind: "request" | "alert";
  intent: Data;
  expiresAt: string;
  usedAt: string | null;
}
export interface Outbox {
  id: string;
  kind: "verification" | "alert" | "reminder" | "partner" | "staff_invite";
  unitId: string | null;
  payload: Data;
  attempts: number;
  status: "pending" | "leased" | "sent" | "failed" | "cancelled";
  nextAt: string;
  createdAt: string;
  leaseToken?: string;
}
export interface Report {
  id: string;
  unitId: string;
  category: string;
  message: string;
  status: string;
  createdAt: string;
}
export interface Claim {
  id: string;
  hospitalId: string;
  userId: string;
  message: string;
  status: string;
  createdAt: string;
}
export interface AdminRecord extends Data {
  id: string;
}
export interface State {
  units: Unit[];
  memberships: Membership[];
  audit: Audit[];
  keys: PartnerKey[];
  events: Incoming[];
  forecasts: Forecast[];
  requests: BedRequest[];
  holds: Hold[];
  subscriptions: Subscription[];
  verifications: Verification[];
  outbox: Outbox[];
  reports: Report[];
  claims: Claim[];
  imports: AdminRecord[];
  seo: AdminRecord[];
  redirects: AdminRecord[];
}
export class DomainError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: Data,
  ) {
    super(message);
  }
}
