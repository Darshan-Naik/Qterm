export type OrchestratorApprovalMode = "autonomous" | "gated";

/** Roles the lead may hire: every enabled role but the lead's own. */
export function hireableRoles<T extends { name: string; enabled: boolean }>(roles: readonly T[]): T[] {
  return roles.filter((r) => r.name !== "lead" && r.enabled);
}
