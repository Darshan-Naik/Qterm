// Pure helpers for the file tree: project-relative, "/"-separated paths and
// the flat list of rows the tree renders (and the keyboard walks).
import type { DirEntry } from "./types";

export type TreeRow = { entry: DirEntry; depth: number };

export function parentOf(path: string): string {
  const idx = path.lastIndexOf("/");
  return idx === -1 ? "" : path.slice(0, idx);
}

export function baseName(path: string): string {
  const idx = path.lastIndexOf("/");
  return idx === -1 ? path : path.slice(idx + 1);
}

export function joinPath(dir: string, name: string): string {
  return dir ? `${dir}/${name}` : name;
}

/** True when `target` is `ancestor` or lives somewhere under it. */
export function isAncestorOf(ancestor: string, target: string): boolean {
  if (ancestor === target) return true;
  if (!ancestor) return true;
  return target.startsWith(`${ancestor}/`);
}

/** Where a name's stem ends: rename selects "app" in "app.test.ts". */
export function stemEnd(name: string): number {
  const idx = name.indexOf(".", 1);
  return idx <= 0 ? name.length : idx;
}

/** The folder an action on this row applies to: a folder itself, or a file's folder. */
export function folderFor(entry: DirEntry | null | undefined): string {
  if (!entry) return "";
  return entry.kind === "dir" ? entry.path : parentOf(entry.path);
}

/** Why a name can't be used for a new or renamed entry. Null when it's fine. */
export function invalidName(name: string): string | null {
  const n = name.trim();
  if (!n) return "Enter a name";
  if (n === "." || n === "..") return "Not a valid name";
  if (/[\\/]/.test(n)) return "Names can't contain slashes";
  return null;
}

/**
 * The visible rows in order. A filter keeps entries whose path contains it,
 * plus the open folders that lead to them.
 */
export function flattenVisible(
  root: DirEntry[],
  children: Record<string, DirEntry[] | undefined>,
  expanded: ReadonlySet<string>,
  filter = "",
): TreeRow[] {
  const q = filter.trim().toLowerCase();
  const out: TreeRow[] = [];
  const walk = (entries: DirEntry[], depth: number) => {
    for (const entry of entries) {
      const open = entry.kind === "dir" && expanded.has(entry.path);
      const before = out.length;
      out.push({ entry, depth });
      if (open) walk(children[entry.path] || [], depth + 1);
      if (q && out.length === before + 1 && !entry.path.toLowerCase().includes(q)) out.pop();
    }
  };
  walk(root, 0);
  return out;
}

/** Row index for a path, or -1. */
export function rowIndex(rows: TreeRow[], path: string | null): number {
  if (path == null) return -1;
  for (let i = 0; i < rows.length; i++) if (rows[i].entry.path === path) return i;
  return -1;
}

/** Remap a path (and anything under it) after a move or rename. */
export function remapPath(path: string, from: string, to: string): string {
  if (path === from) return to;
  if (path.startsWith(`${from}/`)) return to + path.slice(from.length);
  return path;
}
