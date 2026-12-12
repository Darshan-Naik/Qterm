/** What a tool call's input means, so it can be shown as that rather than as JSON. */

export type ToolField = { key: string; label: string; text: string; block: boolean; mono: boolean };

export type ToolInputView =
  | { type: "edits"; path?: string; edits: { oldText: string; newText: string }[] }
  | { type: "command"; command: string; description?: string; fields: ToolField[] }
  | { type: "read"; path: string; range?: string }
  | { type: "fields"; fields: ToolField[] }
  | { type: "raw"; text: string }
  | { type: "none" };

export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** The file a tool call is about, when it is about one. */
export function filePathOf(input: unknown): string | null {
  const args = asRecord(input);
  const path = args.file_path ?? args.notebook_path ?? args.path;
  return typeof path === "string" && path ? path : null;
}

const FIELD_LABELS: Record<string, string> = {
  file_path: "File",
  notebook_path: "Notebook",
  path: "In",
  pattern: "Pattern",
  glob: "Files matching",
  type: "File type",
  output_mode: "Show",
  head_limit: "Limit",
  url: "Address",
  query: "Search for",
  prompt: "Prompt",
  description: "Purpose",
  subagent_type: "Agent",
  run_in_background: "In the background",
  timeout: "Time limit",
  command: "Command",
};

export function fieldLabel(key: string): string {
  const known = FIELD_LABELS[key];
  if (known) return known;
  const words = key
    .replace(/[_-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function fieldText(key: string, value: unknown): string {
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (key === "timeout" && typeof value === "number") {
    return value >= 1000 ? `${Math.round(value / 1000)}s` : `${value}ms`;
  }
  if (typeof value === "string" || typeof value === "number") return String(value);
  return JSON.stringify(value, null, 2);
}

/** Paths shown relative to the session's folder: the shared prefix only hides what matters. */
export function relativeTo(cwd: string, text: string): string {
  const root = (cwd || "").replace(/\/+$/, "");
  return root ? text.split(`${root}/`).join("") : text;
}

const PATH_FIELDS = new Set(["file_path", "notebook_path", "path"]);

function toFields(entries: [string, unknown][]): ToolField[] {
  return entries
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(([key, value]) => {
      const text = fieldText(key, value);
      const block = text.includes("\n") || text.length > 120;
      return { key, label: fieldLabel(key), text, block, mono: typeof value !== "string" || block };
    });
}

function readRange(args: Record<string, unknown>): string | undefined {
  const offset = typeof args.offset === "number" ? args.offset : null;
  const limit = typeof args.limit === "number" ? args.limit : null;
  if (offset !== null && limit !== null) return `lines ${offset} to ${offset + limit - 1}`;
  if (offset !== null) return `from line ${offset}`;
  if (limit !== null) return `first ${limit} lines`;
  return undefined;
}

/** How a call's input should be shown: an edit as lines changed, a command as the command, a read as the file. */
export function describeToolInput(input: unknown, cwd = ""): ToolInputView {
  if (input === undefined || input === null) return { type: "none" };
  if (typeof input !== "object") return { type: "raw", text: String(input) };
  const args = Object.fromEntries(
    Object.entries(asRecord(input)).map(([key, value]) => [
      key,
      PATH_FIELDS.has(key) && typeof value === "string" ? relativeTo(cwd, value) : value,
    ])
  );
  const path = filePathOf(args) ?? undefined;

  if (typeof args.old_string === "string" && typeof args.new_string === "string") {
    return { type: "edits", path, edits: [{ oldText: args.old_string, newText: args.new_string }] };
  }
  if (Array.isArray(args.edits)) {
    const edits = (args.edits as unknown[])
      .map(asRecord)
      .filter((e) => typeof e.old_string === "string" && typeof e.new_string === "string")
      .map((e) => ({ oldText: e.old_string as string, newText: e.new_string as string }));
    if (edits.length > 0) return { type: "edits", path, edits };
  }
  if (typeof args.content === "string" && path) {
    return { type: "edits", path, edits: [{ oldText: "", newText: args.content }] };
  }
  if (typeof args.command === "string" || Array.isArray(args.command)) {
    const command = Array.isArray(args.command)
      ? (args.command as unknown[]).map(String).join(" ")
      : (args.command as string);
    const rest = Object.entries(args).filter(([k]) => k !== "command" && k !== "description");
    const description =
      typeof args.description === "string" && args.description ? args.description : undefined;
    return { type: "command", command, description, fields: toFields(rest) };
  }
  const others = Object.keys(args).filter((k) => !PATH_FIELDS.has(k));
  if (path && others.every((k) => k === "offset" || k === "limit")) {
    return { type: "read", path, range: readRange(args) };
  }
  const fields = toFields(Object.entries(args));
  if (fields.length > 0) return { type: "fields", fields };
  return { type: "raw", text: JSON.stringify(input, null, 2) };
}

const lineCount = (text: string): number => (text ? text.replace(/\n$/, "").split("\n").length : 0);

/** Lines an edit adds and removes, from its input, when no diff was reported. */
export function inputEditStats(input: unknown): { additions: number; deletions: number } | null {
  const view = describeToolInput(input);
  if (view.type !== "edits") return null;
  let additions = 0;
  let deletions = 0;
  for (const e of view.edits) {
    additions += lineCount(e.newText);
    deletions += lineCount(e.oldText);
  }
  return { additions, deletions };
}

/** Builds a bare unified diff from replaced text, so input-only edits render like reported ones. */
export function editsToDiff(edits: { oldText: string; newText: string }[]): string {
  const out: string[] = [];
  for (const e of edits) {
    const oldLines = e.oldText ? e.oldText.replace(/\n$/, "").split("\n") : [];
    const newLines = e.newText ? e.newText.replace(/\n$/, "").split("\n") : [];
    out.push(`@@ -${oldLines.length ? 1 : 0},${oldLines.length} +${newLines.length ? 1 : 0},${newLines.length} @@`);
    for (const l of oldLines) out.push(`-${l}`);
    for (const l of newLines) out.push(`+${l}`);
  }
  return out.join("\n");
}
