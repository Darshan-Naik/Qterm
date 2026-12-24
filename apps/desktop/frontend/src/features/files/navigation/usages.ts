// What the usages panel lists and how: pure, so it can be tested without an
// editor. A usage's line and columns are one-based, as the editor's are.

export type UsageKind = "reference" | "declaration" | "lazy" | "import";

export type Usage = {
  absPath: string;
  /** Path to show: from the project's root when the file is in it. */
  label: string;
  line: number;
  column: number;
  /** Where the name ends, when it ends on the same line. */
  endColumn?: number;
  /** The line's text without its indent, and how long that indent was. */
  text: string;
  indent: number;
  kind: UsageKind;
};

export type EditorPlace = { lineNumber: number; column: number };
export type EditorRange = {
  startLineNumber: number;
  startColumn: number;
  endLineNumber: number;
  endColumn: number;
};

export function containsPlace(range: EditorRange, at: EditorPlace): boolean {
  if (at.lineNumber < range.startLineNumber || at.lineNumber > range.endLineNumber) return false;
  if (at.lineNumber === range.startLineNumber && at.column < range.startColumn) return false;
  return at.lineNumber !== range.endLineNumber || at.column <= range.endColumn;
}

/** A path as shown in a project: relative to its root when inside it. */
export function labelIn(root: string, absPath: string): string {
  const base = root.replace(/\/+$/, "");
  return base && absPath.startsWith(`${base}/`) ? absPath.slice(base.length + 1) : absPath;
}

/** How many lines a long import list is followed up to its start. */
const IMPORT_LINES = 60;

/** Whether a zero-based line of a file is part of an import of another module. */
export function isInImport(lines: readonly string[], line: number): boolean {
  for (let i = line; i >= 0 && line - i < IMPORT_LINES; i--) {
    const text = lines[i] ?? "";
    if (/^\s*import\b(?!\s*[(.])/.test(text)) return true;
    // Only names, commas and braces come between an import and its end.
    if (!/^[\w$\s,{}*]*(?:from\s*["'][^"']*["'];?\s*)?$/.test(text)) return false;
    if (i < line && /[}"';]/.test(text)) return false;
  }
  return false;
}

const LAZY_CALL = /\b(?:lazy\w*|dynamic|loadable|defineAsyncComponent)\s*\(|=>\s*import\s*\(/i;

/** Whether a line loads what it names on demand. */
export const isLazyLine = (text: string): boolean => LAZY_CALL.test(text);

/**
 * Whether the name at a place is what its file exports by default. Language
 * servers leave the import() calls that load such a file out of its usages.
 */
export function isDefaultExport(source: string, lineText: string, name: string): boolean {
  if (/\bexport\s+default\b/.test(lineText)) return true;
  if (!name) return false;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(
    `^\\s*export\\s+default\\s+(?:(?:React\\.)?(?:memo|forwardRef)\\s*\\(\\s*)*${escaped}(?![\\w$])`,
    "m",
  ).test(source);
}

const lineKey = (u: Pick<Usage, "absPath" | "line">) => `${u.absPath}:${u.line}`;

/** Adds usages found another way, leaving out lines already listed. */
export function mergeUsages(found: Usage[], extra: Usage[]): Usage[] {
  const seen = new Set(found.map(lineKey));
  const out = [...found];
  for (const u of extra) {
    if (seen.has(lineKey(u))) continue;
    seen.add(lineKey(u));
    out.push(u);
  }
  return out;
}

/**
 * Splits off the declaration, and the line the search was made from: neither
 * is a use someone is looking for, so they go last and don't count.
 */
export function splitUsages(
  all: Usage[],
  from: { absPath: string; line: number },
): { usages: Usage[]; own: Usage[] } {
  const usages: Usage[] = [];
  const own: Usage[] = [];
  for (const u of all) {
    if (u.kind === "declaration" || lineKey(u) === lineKey(from)) own.push({ ...u, kind: "declaration" });
    else usages.push(u);
  }
  return { usages, own };
}

/** The only line a name is used on, when there is just one. */
export function onlyUsage(usages: Usage[]): Usage | null {
  return usages.length > 0 && new Set(usages.map(lineKey)).size === 1 ? usages[0] : null;
}

/** Usages whose path or line has every word typed. */
export function filterUsages(usages: Usage[], query: string): Usage[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return usages;
  return usages.filter((u) => {
    const text = `${u.label} ${u.text}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

export const countFiles = (usages: Usage[]): number => new Set(usages.map((u) => u.absPath)).size;

/** The line's text around the name used on it, for marking it. */
export function previewParts(u: Usage): { before: string; name: string; after: string } {
  const at = (column: number) => Math.min(u.text.length, Math.max(0, column - 1 - u.indent));
  const start = at(u.column);
  const end = u.endColumn ? at(u.endColumn) : start;
  if (end <= start) return { before: u.text, name: "", after: "" };
  return { before: u.text.slice(0, start), name: u.text.slice(start, end), after: u.text.slice(end) };
}
