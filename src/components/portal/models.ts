import type { AdminRecord, Audit, BedRequest, Claim, Membership, Outbox, PartnerKey, PublicUnit, Report } from "../../server/types";

export type StaffUnit = PublicUnit & { externalUnitId?: string; overrideUntil?: string | null; manualMinutes?: number; apiMinutes?: number; reportedReady?: number | null; reminderEmail?: string | null };
export interface Workspace {
  member: Membership;
  units: StaffUnit[];
  requests: Pick<BedRequest, "id" | "unitId" | "status" | "kind" | "contact" | "createdAt" | "expiresAt">[];
  keys: Omit<PartnerKey, "verifier">[];
  audit: Audit[];
  staff: Membership[];
  reports: Report[];
  claims: Claim[];
  imports: AdminRecord[];
  seo: AdminRecord[];
  failedDeliveries: Pick<Outbox, "id" | "kind" | "attempts" | "status" | "createdAt">[];
}
