import { randomUUID } from "node:crypto";
import { DomainError, type Data, type State, type Membership } from "./types";
export function authorize(
  state: State,
  userId: string,
  unitId?: string,
  adminOnly = false,
): Membership {
  const member = state.memberships.find((row) => row.userId === userId);
  if (!member)
    throw new DomainError(
      403,
      "NO_MEMBERSHIP",
      "An approved staff membership is required.",
    );
  if (!member.active)
    throw new DomainError(
      403,
      "INACTIVE_MEMBERSHIP",
      "This membership is inactive.",
    );
  if (adminOnly && member.role === "unit_staff")
    throw new DomainError(
      403,
      "ADMIN_REQUIRED",
      "Hospital administrator access is required.",
    );
  if (unitId) {
    const unit = state.units.find((row) => row.id === unitId);
    if (
      !unit ||
      (member.role !== "platform_admin" &&
        (member.hospitalId !== unit.hospitalId ||
          (member.role === "unit_staff" && !member.unitIds.includes(unit.id))))
    )
      throw new DomainError(
        403,
        "UNIT_ACCESS_DENIED",
        "This unit is outside your assignments.",
      );
  }
  return member;
}
export function recordAudit(
  state: State,
  actor: string,
  unitId: string | null,
  action: string,
  details: Data = {},
) {
  const hospitalId =
    state.units.find((row) => row.id === unitId)?.hospitalId ??
    state.memberships.find((row) => row.userId === actor)?.hospitalId ??
    null;
  state.audit.push({
    id: randomUUID(),
    actor,
    unitId,
    action,
    details,
    hospitalId,
    at: new Date().toISOString(),
  });
}
