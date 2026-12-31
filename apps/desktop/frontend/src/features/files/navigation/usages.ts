// Where names lead and are used: pure, so it can be tested without an editor.
// Lines and columns are one-based, as the editor's are.

/** How a file is brought in where it is used. */
export type UsageKind = "lazy" | "import";

export type Usage = {
  absPath: string;
  /** Path to show: from the project's root. */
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

/** Places found another way, added on lines not listed yet. */
export function addPlaces<T extends { absPath: string; range: EditorRange }>(found: T[], extra: readonly T[]): T[] {
  const keyOf = (p: T) => `${p.absPath}:${p.range.startLineNumber}`;
  const seen = new Set(found.map(keyOf));
  const out = [...found];
  for (const place of extra) {
    if (seen.has(keyOf(place))) continue;
    seen.add(keyOf(place));
    out.push(place);
  }
  return out;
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
