export type { Action, Runtime, Script, Scripts as ProjectScripts } from "../../../bindings/qterm/internal/projectscripts/models";

export type ScriptGroup = { id: "running" | "pinned" | "all"; label: string; names: string[] };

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

/** Case-insensitive subsequence match ("bd" finds "build:docs"). */
export function matchesFilter(filter: string, name: string): boolean {
  const q = filter.trim().toLowerCase();
  if (!q) return true;
  const n = name.toLowerCase();
  if (n.includes(q)) return true;
  let i = 0;
  for (const ch of n) {
    if (ch === q[i]) i += 1;
    if (i === q.length) return true;
  }
  return false;
}

/** Running first, then pinned, then the rest in the project's order. */
export function groupScripts(names: string[], running: Set<string>, pinned: string[]): ScriptGroup[] {
  const pin = new Set(pinned);
  const groups: ScriptGroup[] = [
    { id: "running", label: "Running", names: names.filter((n) => running.has(n)) },
    { id: "pinned", label: "Pinned", names: names.filter((n) => !running.has(n) && pin.has(n)) },
    { id: "all", label: "Scripts", names: names.filter((n) => !running.has(n) && !pin.has(n)) },
  ];
  return groups.filter((g) => g.names.length > 0);
}
