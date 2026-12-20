/** How much of each kind an archive (or one project's part of it) holds. */
export type ArchiveCounts = { sessions: number; orchestrators: number; automations: number };

function counted(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "3 sessions, 1 orchestrator and 2 automations"; kinds with none are left out. */
export function archiveCountLabel(counts: ArchiveCounts): string {
  const parts: string[] = [];
  if (counts.sessions > 0) parts.push(counted(counts.sessions, "session", "sessions"));
  if (counts.orchestrators > 0) parts.push(counted(counts.orchestrators, "orchestrator", "orchestrators"));
  if (counts.automations > 0) parts.push(counted(counts.automations, "automation", "automations"));
  if (parts.length <= 1) return parts[0] || "";
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

export function archiveTotal(counts: ArchiveCounts): number {
  return counts.sessions + counts.orchestrators + counts.automations;
}

/** The confirm title for emptying it: "Delete 3 sessions and 1 orchestrator in Web?" */
export function emptyArchiveTitle(counts: ArchiveCounts, scope?: string): string {
  return `Delete ${archiveCountLabel(counts)}${scope ? ` in ${scope}` : ""}?`;
}
