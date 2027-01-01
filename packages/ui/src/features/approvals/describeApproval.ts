import type { ChatApproval } from "@/features/chat/types";
import { lineDiff } from "../../lib/lineDiff.ts";
import { approvalPath, type ApprovalPath } from "./approvalPath.ts";
import { headingOf, type HeadingServer } from "./approvalHeading.ts";

/**
 * Everything a request holds, for whatever draws it. The rule it serves: what
 * is shown is what will run or change, to the letter. Nothing is cut, reworded
 * or left out here; what is folded away is the card's choice, and it says so.
 */

/** One field of the request that isn't drawn some other way. */
export type ApprovalField = {
  key: string;
  /** Words for the user, not something a machine reads. */
  prose: boolean;
  /** The app has no name for it: pointed out. */
  unknown: boolean;
  /** It changes nothing about what runs: it needs no word on a closed card. */
  quiet: boolean;
  text: string;
  path?: ApprovalPath;
};

/** What happens to one file. */
export type ApprovalFile = {
  verb: "Edit" | "Write" | "Create" | "Delete" | "Move";
  path?: ApprovalPath;
  movedTo?: ApprovalPath;
  /** The rows of its diff, sign first; "@" and "\" open the ones that aren't lines of the file. */
  rows: string[];
  added: number;
  removed: number;
  fields: ApprovalField[];
};

export type DescribedApproval = {
  /** What kind of thing is asked, without what it is asked of. */
  label: string;
  /** The tool server it is asked of. */
  server?: HeadingServer;
  /** The sub-agent asking, when it isn't the agent itself. */
  whose?: string;
  command?: string;
  paths: ApprovalPath[];
  files: ApprovalFile[];
  fields: ApprovalField[];
  /** Why, unless the request itself says it already. */
  reason: string;
  /** The one thing the closed row shows, in full on hover when it is shortened. */
  value?: { text: string; full?: string };
  /** A word for what the closed row leaves out. */
  hint: string;
  /** There is something behind the row to open. */
  expandable: boolean;
  /** …that has to be seen before the keyboard may allow it. */
  hasMore: boolean;
  /** It says nothing of what it will do. */
  empty: boolean;
};

type Args = Record<string, unknown>;

const asArgs = (value: unknown): Args =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Args) : {};

const PATH_FIELDS = new Set(["file_path", "notebook_path", "path", "cwd", "grantRoot"]);
const PROSE_FIELDS = new Set(["description", "prompt", "brief", "reason", "title", "message", "details"]);
const FILE_FIELDS = ["file_path", "notebook_path", "path", "files"];
const SHELL_TOOLS = new Set(["Bash", "PowerShell", "Monitor"]);
const EDIT_TOOLS = new Set(["Edit", "MultiEdit", "Write", "NotebookEdit"]);

const VERBS: Record<string, ApprovalFile["verb"]> = {
  add: "Create",
  create: "Create",
  delete: "Delete",
  remove: "Delete",
  move: "Move",
  rename: "Move",
  write: "Write",
};

const isStrings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length > 0 && value.every((v) => typeof v === "string");

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** The rows of a unified diff, without the file headers above its first hunk. */
function diffRows(diff: string): string[] {
  const rows = diff.replace(/\n$/, "").split("\n");
  const first = rows.findIndex((row) => row.startsWith("@@"));
  return first < 0 ? rows : rows.slice(first);
}

function file(verb: ApprovalFile["verb"], rows: string[], rest: Partial<ApprovalFile> = {}): ApprovalFile {
  return {
    verb,
    rows,
    added: rows.filter((r) => r[0] === "+").length,
    removed: rows.filter((r) => r[0] === "-").length,
    fields: [],
    ...rest,
  };
}

const LISTS: { key: string; rows: (entry: Args) => string[] | null; used: string[] }[] = [
  {
    key: "edits",
    used: ["old_string", "new_string"],
    rows: (e) =>
      typeof e.old_string === "string" && typeof e.new_string === "string"
        ? lineDiff(e.old_string, e.new_string)
        : null,
  },
  {
    key: "fileChanges",
    used: ["oldText", "newText"],
    rows: (e) =>
      typeof e.oldText === "string" && typeof e.newText === "string" ? lineDiff(e.oldText, e.newText) : null,
  },
  {
    key: "diffs",
    used: ["diff"],
    rows: (e) => (typeof e.diff === "string" ? (e.diff ? diffRows(e.diff) : []) : null),
  },
];

export function describeApproval(approval: ChatApproval): DescribedApproval {
  const { folder, home, toolName = "" } = approval;
  const args = asArgs(approval.input);
  const unknown = new Set(approval.unknown);
  const harmless = new Set(approval.harmless);
  const pathOf = (text: string) => approvalPath(text, folder, home);
  const fieldOf = (key: string, value: unknown): ApprovalField => ({
    key,
    prose: typeof value === "string" && PROSE_FIELDS.has(key),
    unknown: unknown.has(key),
    quiet: harmless.has(key),
    text: typeof value === "string" ? value : (JSON.stringify(value, null, 2) ?? String(value)),
    ...(typeof value === "string" && PATH_FIELDS.has(key) ? { path: pathOf(value) } : {}),
  });

  const drawn = new Set<string>();
  const command = typeof args.command === "string" ? args.command : undefined;
  if (command !== undefined) drawn.add("command");

  const paths: ApprovalPath[] = [];
  for (const key of FILE_FIELDS) {
    const value = args[key];
    const named = typeof value === "string" && value ? [value] : key === "files" && isStrings(value) ? value : [];
    for (const text of named) if (!paths.some((p) => p.text === text)) paths.push(pathOf(text));
    if (named.length) drawn.add(key);
  }

  // ── What it changes in files ──
  const files: ApprovalFile[] = [];
  if (typeof args.old_string === "string" && typeof args.new_string === "string") {
    drawn.add("old_string").add("new_string");
    files.push(file("Edit", lineDiff(args.old_string, args.new_string)));
  }
  for (const list of LISTS) {
    const entries = Array.isArray(args[list.key]) ? (args[list.key] as unknown[]).map(asArgs) : [];
    const rows = entries.map(list.rows);
    // One entry that isn't a change makes the whole list a plain field: shown
    // as it came rather than in part.
    if (entries.length === 0 || rows.some((r) => r === null)) continue;
    drawn.add(list.key);
    entries.forEach((entry, i) => {
      const verb = typeof entry.movePath === "string" ? "Move" : (VERBS[String(entry.kind)] ?? "Edit");
      const used = new Set([...list.used, "path", "movePath", "kind"]);
      files.push(
        file(verb, rows[i] as string[], {
          ...(typeof entry.path === "string" ? { path: pathOf(entry.path) } : {}),
          ...(typeof entry.movePath === "string" ? { movedTo: pathOf(entry.movePath) } : {}),
          fields: Object.entries(entry)
            .filter(([key]) => !used.has(key))
            .map(([key, value]) => fieldOf(key, value)),
        })
      );
    });
  }
  if (typeof args.diff === "string" && args.diff.trim()) {
    drawn.add("diff");
    files.push(file("Edit", diffRows(args.diff)));
  }
  if (typeof args.content === "string" && paths.length > 0) {
    drawn.add("content");
    files.push(file("Write", lineDiff("", args.content)));
  }
  if (files.length === 0 && approval.diff?.trim()) files.push(file("Edit", diffRows(approval.diff)));

  // The known ones first, as they say most.
  const fields = Object.entries(args)
    .filter(([key, value]) => !drawn.has(key) && value !== undefined)
    .map(([key, value]) => fieldOf(key, value))
    .sort((a, b) => Number(a.unknown) - Number(b.unknown));

  const { label, server, whose } = headingOf(approval);
  const reason = reasonOf(approval, paths, command);
  const changes = approval.changes ?? [];
  const onlyChange = changes.length === 1 && !changes[0].text ? changes[0] : undefined;

  // ── The closed row ──
  const said = (path: ApprovalPath) => ({
    text: path.isFolder ? `${path.shown} · the session’s folder` : path.shown,
    ...(path.shown === path.text ? {} : { full: path.text }),
  });
  const rowField =
    command === undefined && files.length === 0 && changes.length === 0
      ? fields.find((f) => !f.prose && !f.quiet && !f.text.includes("\n"))
      : undefined;
  let value: DescribedApproval["value"];
  if (command !== undefined) {
    const lines = command.split("\n");
    value = { text: lines.length === 1 ? command : `${lines[0]} ⋯ ${lines[lines.length - 1]}` };
  } else if (onlyChange) {
    value = { text: `${onlyChange.name}: ${onlyChange.from || "nothing"} → ${onlyChange.to || "nothing"}` };
  } else if (rowField) value = rowField.path ? said(rowField.path) : { text: rowField.text };
  else if (paths[0]) value = said(paths[0]);

  const hidden = fields.filter((f) => f !== rowField);
  const loud = hidden.filter((f) => !f.quiet);
  const others =
    loud.filter((f) => f.unknown).length + files.reduce((n, f) => n + f.fields.filter((x) => x.unknown).length, 0);
  const lines = command?.split("\n").length ?? 0;
  const values = loud.filter((f) => !f.prose).length;
  const hasMore =
    files.length > 0 ||
    lines > 1 ||
    loud.length > 0 ||
    paths.length > 1 ||
    !!reason ||
    (changes.length > 0 && !onlyChange);
  const hint = others
    ? plural(others, "other field")
    : changes.length > 1
      ? plural(changes.length, "change")
      : files.length > 0
        ? ""
        : lines > 1
          ? plural(lines, "line")
          : values
            ? plural(values, "field")
            : hasMore
              ? "more"
              : "";

  const nothing = command === undefined && files.length === 0 && fields.length === 0 && changes.length === 0;
  return {
    label,
    server,
    whose,
    command,
    paths,
    files,
    fields,
    reason,
    value,
    hint,
    hasMore,
    expandable: hasMore || hidden.length > 0,
    // A command with no command, or an edit with no change, leaves the user
    // blind even when a path is named.
    empty:
      nothing && (SHELL_TOOLS.has(toolName) || EDIT_TOOLS.has(toolName) || (paths.length === 0 && !reason)),
  };
}

/** Why, without the lines the request already says. */
function reasonOf(approval: ChatApproval, paths: ApprovalPath[], command?: string): string {
  const covered = (text: string) =>
    paths.some((p) => p.text === text || p.shown === text) || !!command?.includes(text);
  return (approval.reason ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => {
      if (!line) return false;
      const path = /^Path: (.+)$/.exec(line)?.[1];
      return path ? !covered(path) : line !== approval.title && !covered(line);
    })
    .join("\n");
}
