import type { AgentPick } from "@/features/agent-choices";

export type Role = {
  id: string;
  /** What the lead hires it by. */
  name: string;
  label: string;
  icon?: string;
  description: string;
  systemPrompt: string;
  writes: boolean;
  requiredSkills?: string[];
  resources?: string[];
  agents?: AgentPick[];
  builtIn?: boolean;
  enabled: boolean;
};

/** Fewer than this many roles on, the lead's among them, and no orchestrator can start (matches Go orchestrators.MinRoles). */
export const MIN_ROLES = 2;

export const isLeadRole = (role: Pick<Role, "name">): boolean => role.name === "lead";

/** The lead can't be switched off. */
export const enabledRoles = (roles: Role[]): number => roles.filter((r) => isLeadRole(r) || r.enabled).length;

export const newRole = (): Role => ({
  id: "",
  name: "",
  label: "",
  icon: "sparkles",
  description: "",
  systemPrompt: "",
  writes: false,
  builtIn: false,
  enabled: true,
});

export function hireIdFrom(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function parseList(text: string): string[] {
  return text
    .split(/[,\n]/)
    .map((v) => v.trim())
    .filter(Boolean);
}

/** The second line of a role in the list. */
export function roleFacts(role: Role, agentName: (id: string) => string): string {
  const count = (list: string[] | undefined, one: string) =>
    list?.length ? `${list.length} ${one}${list.length === 1 ? "" : "s"}` : "";
  return [
    role.writes ? "Can edit files" : "Read-only",
    role.agents?.map((a) => agentName(a.adapterId)).join(", then "),
    count(role.requiredSkills, "skill"),
    count(role.resources, "resource"),
  ]
    .filter(Boolean)
    .join(" · ");
}
