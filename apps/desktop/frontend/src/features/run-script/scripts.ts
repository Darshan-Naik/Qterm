export type PackageManager = "pnpm" | "yarn" | "bun" | "npm";

export type ProjectScripts = {
  /** package.json script names in file order. */
  scripts: string[];
  packageManager: PackageManager | null;
};

export type ScriptGroup = { id: "running" | "pinned" | "all"; label: string; names: string[] };

/** Lock files that name a package manager, most specific first. */
export const LOCK_FILES: [string, PackageManager][] = [
  ["pnpm-lock.yaml", "pnpm"],
  ["bun.lock", "bun"],
  ["bun.lockb", "bun"],
  ["yarn.lock", "yarn"],
  ["package-lock.json", "npm"],
];

function isManager(value: string): value is PackageManager {
  return value === "pnpm" || value === "yarn" || value === "bun" || value === "npm";
}

/** Script names and the `packageManager` field of a package.json. Null when it isn't JSON. */
export function parsePackageJson(text: string): { scripts: string[]; declared: PackageManager | null } | null {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const pkg = data as { scripts?: unknown; packageManager?: unknown };
  const scripts =
    pkg.scripts && typeof pkg.scripts === "object"
      ? Object.entries(pkg.scripts as Record<string, unknown>)
          .filter(([, cmd]) => typeof cmd === "string")
          .map(([name]) => name)
      : [];
  const field = typeof pkg.packageManager === "string" ? pkg.packageManager.split("@")[0] : "";
  return { scripts, declared: isManager(field) ? field : null };
}

/** `packageManager` wins, then the first lock file present, else npm. */
export function pickPackageManager(declared: PackageManager | null, locks: PackageManager[]): PackageManager {
  return declared ?? locks[0] ?? "npm";
}

export function scriptCommand(pm: PackageManager, name: string): string {
  const quoted = /^[\w:.@/-]+$/.test(name) ? name : `'${name.replace(/'/g, `'\\''`)}'`;
  return pm === "npm" ? `npm run ${quoted}` : `${pm} run ${quoted}`;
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

/** Running first, then pinned, then the rest in package.json order. */
export function groupScripts(names: string[], running: Set<string>, pinned: string[]): ScriptGroup[] {
  const pin = new Set(pinned);
  const groups: ScriptGroup[] = [
    { id: "running", label: "Running", names: names.filter((n) => running.has(n)) },
    { id: "pinned", label: "Pinned", names: names.filter((n) => !running.has(n) && pin.has(n)) },
    { id: "all", label: "Scripts", names: names.filter((n) => !running.has(n) && !pin.has(n)) },
  ];
  return groups.filter((g) => g.names.length > 0);
}
