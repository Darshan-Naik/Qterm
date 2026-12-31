export type { Action, Runtime, Script, Scripts as ProjectScripts } from "../../../bindings/qterm/internal/projectscripts/models";

export type ScriptGroup = { id: "running" | "pinned" | "recent" | "all"; label: string; names: string[] };

/** The badge's cycle order. */
export const PACKAGE_MANAGERS = ["npm", "pnpm", "yarn", "bun"] as const;

/** Terminal keys for the maintenance actions, apart from script names. */
export const INSTALL_KEY = "\0install";
export const CLEAN_KEY = "\0clean";

/**
 * The override after one step of the badge: the next manager, or "" (no
 * override) once the cycle comes back to the detected one.
 */
export function nextPackageManager(effective: string, detected: string | undefined): string {
  const list: readonly string[] = PACKAGE_MANAGERS;
  const next = list[(list.indexOf(effective) + 1) % list.length];
  return detected && next === detected ? "" : next;
}

/** When each script was last run, by name. */
export type LastRuns = Record<string, number>;

const RECENT_LIMIT = 5;

/** The last few run, latest first. */
export function recentNames(runs: LastRuns): string[] {
  return Object.keys(runs)
    .sort((a, b) => runs[b] - runs[a])
    .slice(0, RECENT_LIMIT);
}

/** Running first, then pinned and recent in their own order, then the rest in the project's. */
export function groupScripts(
  names: string[],
  { running, pinned, recent }: { running: ReadonlySet<string>; pinned: string[]; recent: string[] },
): ScriptGroup[] {
  const left = new Set(names);
  const take = (wanted: Iterable<string>) => [...wanted].filter((n) => left.delete(n));
  const groups: ScriptGroup[] = [
    { id: "running", label: "Running", names: take(names.filter((n) => running.has(n))) },
    { id: "pinned", label: "Pinned", names: take(pinned) },
    { id: "recent", label: "Recent", names: take(recent) },
    { id: "all", label: "All scripts", names: [...left] },
  ];
  return groups.filter((g) => g.names.length > 0);
}
