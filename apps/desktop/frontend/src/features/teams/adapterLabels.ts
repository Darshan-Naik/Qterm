/** Quiet labels for installed agent CLIs (never invent product marketing names). */

export type AgentCLIOption = {
  id: string;
  name: string;
  installed?: boolean;
  available?: boolean;
};

export function installedAdapters(list: AgentCLIOption[]): AgentCLIOption[] {
  return (list || []).filter((c) => c.installed);
}

export function adapterLabel(list: AgentCLIOption[], id: string): string {
  const hit = list.find((c) => c.id === id);
  if (hit?.name) return hit.name;
  if (!id || id === "agent") return "Default agent";
  return id;
}
