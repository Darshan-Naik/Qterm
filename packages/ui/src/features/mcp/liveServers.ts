import type { ChatMcpServer, McpLiveStatus, McpServerKind, McpServerStatus } from "../session-inspector/types.ts";

/** A server the agent loads, with how the open chat sees it when there is one. */
export type LiveServer = McpServerStatus & { live?: ChatMcpServer };

/** The agent's own list, and what only the open chat reports beside it. */
export function mergeServers(
  known: readonly McpServerStatus[] | null | undefined,
  inChat: readonly ChatMcpServer[] | null | undefined
): LiveServer[] {
  const byName = new Map((inChat ?? []).map((s) => [s.name, s]));
  const merged: LiveServer[] = (known ?? []).map((s) => ({
    ...s,
    live: byName.get(s.name) ?? byName.get(s.agentName ?? ""),
  }));
  for (const s of inChat ?? []) {
    if (merged.some((m) => m.name === s.name || m.agentName === s.name)) continue;
    merged.push({ name: s.name, kind: "server", target: "", status: s.status, detail: s.detail, live: s });
  }
  return merged;
}

/** The agent's own name for it: what it is reconnected, signed in to and logged by. */
export const serverName = (s: LiveServer): string => s.agentName || s.name;
export const serverLabel = (s: LiveServer): string => s.live?.label || s.name;
export const serverKey = (s: LiveServer): string => `${s.kind}:${serverName(s)}`;
export const serverStatus = (s: LiveServer): McpLiveStatus => s.live?.status ?? s.status;

/** Off for the session is the user's choice, so it is no problem to fix. */
export function needsFixing(s: LiveServer): boolean {
  const status = serverStatus(s);
  return !s.live?.disabled && (status === "needs-auth" || status === "failed");
}

/** What needs the user first, then by name. */
export function sortServers(servers: readonly LiveServer[]): LiveServer[] {
  return [...servers].sort(
    (a, b) => Number(needsFixing(b)) - Number(needsFixing(a)) || serverLabel(a).localeCompare(serverLabel(b))
  );
}

export type ServerGroup = { kind: McpServerKind; label: string; servers: LiveServer[]; problems: number };

// Where a server comes from decides where it is managed.
const KINDS: { kind: McpServerKind; label: string }[] = [
  { kind: "connector", label: "Connectors" },
  { kind: "plugin", label: "Plugins" },
  { kind: "server", label: "Servers" },
];

export function groupServers(servers: readonly LiveServer[]): ServerGroup[] {
  const sorted = sortServers(servers);
  return KINDS.flatMap(({ kind, label }) => {
    const own = sorted.filter((s) => s.kind === kind);
    return own.length ? [{ kind, label, servers: own, problems: own.filter(needsFixing).length }] : [];
  });
}

/** The list in a few words, for where it is folded away. */
export function serversSummary(servers: readonly LiveServer[]): string {
  const problems = servers.filter(needsFixing).length;
  if (problems > 0) return `${problems} to reconnect`;
  return `${servers.filter((s) => !s.live?.disabled && serverStatus(s) === "connected").length} connected`;
}
