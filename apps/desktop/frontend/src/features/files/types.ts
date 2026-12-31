export type DirEntryKind = "file" | "dir" | "symlink";

export type DirEntry = {
  name: string;
  path: string;
  kind: DirEntryKind;
  ignored?: boolean;
};

export type FileRead = {
  path: string;
  kind: "text" | "binary" | "too-large" | "error" | string;
  size?: number;
  mtimeMs?: number;
  content?: string;
  /** What a save made from this read says it was made from. */
  version?: string;
  /** There is no such file, rather than one that can't be read. */
  missing?: boolean;
  error?: string;
};

export type WriteResult = {
  ok: boolean;
  size?: number;
  mtimeMs?: number;
  version?: string;
  /** Someone else got there first and nothing was written: "changed" or "missing". */
  reason?: string;
  error?: string;
};

export type MutateResult = {
  ok: boolean;
  path?: string;
  error?: string;
};

export type SearchMatch = {
  path: string;
  line: number;
  column: number;
  snippet: string;
};

export type SearchOptions = {
  caseSensitive: boolean;
  wholeWord: boolean;
  include: string[];
  exclude: string[];
};

export type ProjectSymbol = {
  name: string;
  kind: string;
  path: string;
  line: number;
  col: number;
};
