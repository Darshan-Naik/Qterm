export type TeamApprovalMode = "autonomous" | "gated";

export const TEAM_APPROVAL_OPTIONS: { value: TeamApprovalMode; label: string }[] = [
  { value: "autonomous", label: "Autonomous" },
  { value: "gated", label: "Gated checkpoints" },
];

/** Roles the lead may hire: every enabled role but the lead's own. */
export function hireableRoles<T extends { name: string; enabled: boolean }>(roles: readonly T[]): T[] {
  return roles.filter((r) => r.name !== "lead" && r.enabled);
}
