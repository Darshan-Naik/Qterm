import { describeToolInput, filePathOf, relativeTo } from "./toolInput.ts";
import type { ChatItem } from "./types.ts";

export type FileTarget = {
  path: string;
  line?: number;
};

const KNOWN_FILE_EXTS = new Set([
  "ts",
  "tsx",
  "js",
  "jsx",
  "mjs",
  "cjs",
  "go",
  "rs",
  "py",
  "rb",
  "php",
  "java",
  "kt",
  "kts",
  "swift",
  "c",
  "cc",
  "cpp",
  "cxx",
  "h",
  "hpp",
  "cs",
  "fs",
  "scala",
  "dart",
  "lua",
  "pl",
  "r",
  "ex",
  "exs",
  "clj",
  "cljs",
  "zig",
  "nim",
  "v",
  "sol",
  "md",
  "mdx",
  "txt",
  "rst",
  "json",
  "jsonc",
  "yaml",
  "yml",
  "toml",
  "ini",
  "cfg",
  "conf",
  "env",
  "xml",
  "html",
  "htm",
  "css",
  "scss",
  "sass",
  "less",
  "svg",
  "vue",
  "svelte",
  "astro",
  "sql",
  "graphql",
  "gql",
  "proto",
  "sh",
  "bash",
  "zsh",
  "fish",
  "ps1",
  "bat",
  "lock",
  "mod",
  "sum",
  "gradle",
  "tf",
  "hcl",
  "prisma",
  "csv",
]);

const KNOWN_BARE_FILES = new Set([
  "Makefile",
  "Dockerfile",
  "Jenkinsfile",
  "Procfile",
  "Gemfile",
  "Rakefile",
  "Brewfile",
  "Justfile",
  "LICENSE",
  "README",
  "CHANGELOG",
  "AGENTS.md",
  "CLAUDE.md",
]);

const DISALLOWED_PATH_CHARS = /[\s"'`()[\]{}<>=;,$*?|&]/;

function stripLineSuffix(raw: string): FileTarget {
  // Handle #L12 or #L12-L34 or #L12C4
  const hashMatch = /^(.+?)#L(\d+)(?:C\d+)?(?:-L?\d+(?:C\d+)?)?$/i.exec(raw);
  if (hashMatch) {
    const line = Number.parseInt(hashMatch[2], 10);
    return { path: hashMatch[1], line: Number.isFinite(line) && line > 0 ? line : undefined };
  }
  // Handle :12 or :12:4
  const colonMatch = /^(.+?):(\d+)(?::\d+)?$/.exec(raw);
  if (colonMatch) {
    const line = Number.parseInt(colonMatch[2], 10);
    return { path: colonMatch[1], line: Number.isFinite(line) && line > 0 ? line : undefined };
  }
  return { path: raw };
}

/**
 * Parses a markdown link href (`file:///...` or relative/absolute file path with
 * optional `#L12` or `:12` line suffix) into a clean file target, or null when
 * it is not a local file reference.
 */
export function parseMarkdownFileHref(rawHref: string): FileTarget | null {
  const trimmed = rawHref.trim();
  if (!trimmed) return null;
  if (/^(https?|mailto|data|javascript|tel|blob):/i.test(trimmed)) return null;
  if (trimmed.startsWith("#")) return null;

  if (/^file:\/\//i.test(trimmed)) {
    const withoutScheme = trimmed.replace(/^file:\/\//i, "");
    const { path: rawPath, line } = stripLineSuffix(withoutScheme);
    let decoded = rawPath;
    try {
      decoded = decodeURIComponent(rawPath);
    } catch {
      /* keep raw */
    }
    if (!decoded) return null;
    return { path: decoded, line };
  }

  const { path: rawPath, line } = stripLineSuffix(trimmed);
  let decoded = rawPath;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    /* keep raw */
  }
  if (!decoded || DISALLOWED_PATH_CHARS.test(decoded)) return null;
  if (decoded.includes("/") || looksLikeFileName(decoded)) {
    return { path: decoded, line };
  }
  return null;
}

function looksLikeFileName(segment: string): boolean {
  if (!segment || segment === "." || segment === "..") return false;
  if (KNOWN_BARE_FILES.has(segment)) return true;
  if (/^\.[a-z0-9._-]+$/i.test(segment) && segment.length > 2) return true;
  // Reject bare numeric/version strings such as "v1.2.3" or "3.14".
  if (/^v?\d+(?:\.\d+)+$/i.test(segment)) return false;
  const dot = segment.lastIndexOf(".");
  if (dot <= 0 || dot === segment.length - 1) return false;
  const ext = segment.slice(dot + 1).toLowerCase();
  return KNOWN_FILE_EXTS.has(ext);
}

/**
 * Parses an inline code span (e.g. `src/app.ts:42`, `apps/desktop/main.go`,
 * `package.json`) into a file target when it unambiguously looks like a path.
 */
export function parseInlineCodeFilePath(rawCode: string): FileTarget | null {
  const trimmed = rawCode.trim();
  if (!trimmed || trimmed.length > 260) return null;
  if (/^(https?|mailto|file|data|ws|wss):/i.test(trimmed)) return null;
  if (DISALLOWED_PATH_CHARS.test(trimmed)) return null;
  if (trimmed.startsWith("-") || trimmed.startsWith("//")) return null;

  const { path, line } = stripLineSuffix(trimmed);
  if (!path || path.endsWith("/")) return null;
  if (path.includes("://")) return null;

  const hasSlash = path.includes("/");
  const base = hasSlash ? path.slice(path.lastIndexOf("/") + 1) : path;
  if (!base || base === "." || base === "..") return null;

  if (hasSlash) {
    // Require either a known file name/extension or a clear path prefix (./, ../, /, ~/)
    // with a valid final segment so things like "foo/bar" with extensions or "./dir/file" match,
    // while avoiding arbitrary prose like "yes/no" or "read/write".
    if (looksLikeFileName(base)) return { path, line };
    if (
      (path.startsWith("./") || path.startsWith("../") || path.startsWith("/") || path.startsWith("~/")) &&
      /^[A-Za-z0-9._-]+$/.test(base) &&
      (line !== undefined || path.split("/").filter(Boolean).length >= 2)
    ) {
      return { path, line };
    }
    return null;
  }

  return looksLikeFileName(base) ? { path, line } : null;
}

/** Parses a `path:line` / `path#Lline` string passed to `onOpenFile`. */
export function splitPathAndLine(raw: string): FileTarget {
  return stripLineSuffix(raw.trim());
}

// ── Lightweight GFM Table Helpers ──────────────────────────────────────────

export type TableAlign = "left" | "center" | "right";

const TABLE_SEP_RE = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)*\|?\s*$/;

export function parseTableCells(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|") && !trimmed.endsWith("\\|")) trimmed = trimmed.slice(0, -1);
  const cells: string[] = [];
  let cur = "";
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === "\\" && trimmed[i + 1] === "|") {
      cur += "|";
      i += 1;
    } else if (trimmed[i] === "|") {
      cells.push(cur.trim());
      cur = "";
    } else {
      cur += trimmed[i];
    }
  }
  cells.push(cur.trim());
  return cells;
}

export function parseTableSeparator(line: string): TableAlign[] | null {
  if (!line.includes("|") && !/^:?-+:?$/.test(line.trim())) return null;
  if (!TABLE_SEP_RE.test(line)) return null;
  const cells = parseTableCells(line);
  if (cells.length === 0) return null;
  const aligns: TableAlign[] = [];
  for (const cell of cells) {
    const c = cell.trim();
    if (!/^:?-{3,}:?$/.test(c)) return null;
    if (c.startsWith(":") && c.endsWith(":")) aligns.push("center");
    else if (c.endsWith(":")) aligns.push("right");
    else aligns.push("left");
  }
  return aligns;
}

export function isTableStart(headerLine: string | undefined, sepLine: string | undefined): boolean {
  if (!headerLine || !sepLine) return false;
  if (!headerLine.includes("|")) return false;
  const aligns = parseTableSeparator(sepLine);
  if (!aligns || aligns.length === 0) return false;
  const headerCells = parseTableCells(headerLine);
  return headerCells.length > 0 && headerCells.length === aligns.length;
}

// ── User Message Tokenization (/command, @file, $skill) ────────────────────

export type UserToken =
  | { kind: "text"; value: string }
  | { kind: "command"; value: string }
  | { kind: "file"; value: string; path: string }
  | { kind: "skill"; value: string };

// Matches /command, @"path with spaces", @path/to/file, or $skill preceded by start or whitespace.
const USER_TOKEN_RE =
  /(^|[\s([{"'])((\/[a-zA-Z][a-zA-Z0-9:_-]*)|(@"[^"\n]+"|@[A-Za-z0-9._~/-][A-Za-z0-9._~:/#-]*)|(\$[a-zA-Z][a-zA-Z0-9:_-]*))/g;

export function tokenizeUserMessage(text: string): UserToken[] {
  if (!text) return [];
  const out: UserToken[] = [];
  let last = 0;
  USER_TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;

  while ((m = USER_TOKEN_RE.exec(text))) {
    const lead = m[1] || "";
    const raw = m[2] || "";
    const tokenStart = m.index + lead.length;

    // Trim trailing sentence punctuation from unquoted @file tokens.
    let cleaned = raw;
    if (m[4] && !raw.startsWith('@"')) {
      cleaned = raw.replace(/[.,;:!?)\]]+$/, "");
      if (cleaned.length <= 1) continue;
    }

    if (tokenStart > last) {
      out.push({ kind: "text", value: text.slice(last, tokenStart) });
    }

    if (m[3]) {
      out.push({ kind: "command", value: cleaned });
    } else if (m[4]) {
      const inner = cleaned.startsWith('@"') && cleaned.endsWith('"')
        ? cleaned.slice(2, -1)
        : cleaned.slice(1);
      out.push({ kind: "file", value: cleaned, path: inner });
    } else if (m[5]) {
      out.push({ kind: "skill", value: cleaned });
    }

    last = tokenStart + cleaned.length;
    USER_TOKEN_RE.lastIndex = last;
  }

  if (last < text.length) {
    out.push({ kind: "text", value: text.slice(last) });
  }
  return out;
}

// ── Per-turn Summary & Minimap Reply Preview ───────────────────────────────

export type TurnSummary = {
  files: string[];
  durationMs: number;
};

const EDIT_TOOL_NAMES = new Set([
  "edit",
  "multiedit",
  "write",
  "notebookedit",
  "apply_patch",
  "replace_file_content",
  "multi_replace_file_content",
  "write_to_file",
  "create_file",
  "str_replace_editor",
]);

function editedFilesFromItem(item: ChatItem, cwd: string): string[] {
  if (item.kind !== "tool" || item.status === "error") return [];
  const name = (item.name || "").toLowerCase();
  const isEdit =
    !!item.diff || EDIT_TOOL_NAMES.has(name) || describeToolInput(item.input).type === "edits";
  if (!isEdit) return [];

  const found = new Set<string>();
  const direct = filePathOf(item.input);
  if (direct) found.add(relativeTo(cwd, direct));

  if (item.diff) {
    for (const line of item.diff.split("\n")) {
      if (!line.startsWith("+++ ")) continue;
      const p = line.slice(4).trim().replace(/^b\//, "");
      if (p && p !== "/dev/null") found.add(relativeTo(cwd, p));
    }
  }
  return [...found];
}

/**
 * Computes per-turn file edit summaries for completed turns, keyed by the last
 * item id in each turn. Only turns that edited at least one file are included.
 */
export function computeTurnSummaries(
  items: readonly ChatItem[],
  working: boolean,
  cwd: string
): Map<string, TurnSummary> {
  const out = new Map<string, TurnSummary>();
  let turnStart = -1;

  const finalize = (endExclusive: number, isFinal: boolean) => {
    if (turnStart < 0 || (isFinal && working)) return;
    const files = new Set<string>();
    let durationMs = 0;
    let anchorId: string | null = null;

    for (let i = turnStart + 1; i < endExclusive; i++) {
      const it = items[i];
      if (!it) continue;
      if (it.kind !== "user") anchorId = it.id;
      if (typeof it.durationMs === "number" && it.durationMs > 0) {
        durationMs += it.durationMs;
      }
      for (const f of editedFilesFromItem(it, cwd)) files.add(f);
    }

    if (anchorId && files.size > 0) {
      out.set(anchorId, { files: [...files], durationMs });
    }
  };

  for (let i = 0; i < items.length; i++) {
    if (items[i].kind === "user") {
      finalize(i, false);
      turnStart = i;
    }
  }
  finalize(items.length, true);
  return out;
}

/** Strips markdown noise into a short plain preview for the minimap tooltip. */
export function closingReplyPreview(text: string, maxLen = 180): string {
  const cleaned = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_`~>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen).trimEnd()}…` : cleaned;
}
