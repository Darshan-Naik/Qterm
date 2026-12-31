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

/** One path, from the session's folder when it is inside it: the shared prefix only hides what matters. */
export function relativeTo(cwd: string, path: string): string {
  const root = (cwd || "").replace(/\/+$/, "").replace(/^\/private(?=\/)/, "");
  if (!root) return path;
  // macOS writes /tmp and /var with /private in front as often as without.
  for (const from of [`/private${root}/`, `${root}/`]) {
    if (path.startsWith(from)) return path.slice(from.length);
  }
  return path;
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

const linesOf = (text: string): string[] => (text ? text.replace(/\n$/, "").split("\n") : []);

/** Past this many cells, lines are told apart by where the change starts and ends only. */
const MAX_LCS_CELLS = 250_000;

/**
 * What becomes of each line when one text replaces another, as the rows of a diff
 * (" kept", "-gone", "+new"): what an edit left alone isn't counted as changed.
 */
export function lineDiff(oldText: string, newText: string): string[] {
  const before = linesOf(oldText);
  const after = linesOf(newText);
  let head = 0;
  while (head < before.length && head < after.length && before[head] === after[head]) head++;
  let tail = 0;
  while (
    tail < before.length - head &&
    tail < after.length - head &&
    before[before.length - 1 - tail] === after[after.length - 1 - tail]
  )
    tail++;
  const gone = before.slice(head, before.length - tail);
  const come = after.slice(head, after.length - tail);
  const out = before.slice(0, head).map((l) => ` ${l}`);
  if (gone.length * come.length > MAX_LCS_CELLS) {
    out.push(...gone.map((l) => `-${l}`), ...come.map((l) => `+${l}`));
  } else {
    // shared[i][j]: the most lines gone[i..] and come[j..] have in common, in order.
    const width = come.length + 1;
    const shared = new Uint32Array((gone.length + 1) * width);
    for (let i = gone.length - 1; i >= 0; i--) {
      for (let j = come.length - 1; j >= 0; j--) {
        shared[i * width + j] =
          gone[i] === come[j]
            ? shared[(i + 1) * width + j + 1] + 1
            : Math.max(shared[(i + 1) * width + j], shared[i * width + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < gone.length || j < come.length) {
      if (i < gone.length && j < come.length && gone[i] === come[j]) {
        out.push(` ${gone[i++]}`);
        j++;
      } else if (i < gone.length && (j >= come.length || shared[(i + 1) * width + j] >= shared[i * width + j + 1])) {
        out.push(`-${gone[i++]}`);
      } else out.push(`+${come[j++]}`);
    }
  }
  out.push(...before.slice(before.length - tail).map((l) => ` ${l}`));
  return out;
}

/** Lines an edit adds and removes, from its input, when no diff was reported. */
export function inputEditStats(input: unknown): { additions: number; deletions: number } | null {
  const view = describeToolInput(input);
  if (view.type !== "edits") return null;
  let additions = 0;
  let deletions = 0;
  for (const e of view.edits) {
    for (const row of lineDiff(e.oldText, e.newText)) {
      if (row[0] === "+") additions += 1;
      else if (row[0] === "-") deletions += 1;
    }
  }
  return { additions, deletions };
}

/** Builds a bare unified diff from replaced text, so input-only edits render like reported ones. */
export function editsToDiff(edits: { oldText: string; newText: string }[]): string {
  const out: string[] = [];
  for (const e of edits) {
    const rows = lineDiff(e.oldText, e.newText);
    const olds = rows.filter((r) => r[0] !== "+").length;
    const news = rows.filter((r) => r[0] !== "-").length;
    out.push(`@@ -${olds ? 1 : 0},${olds} +${news ? 1 : 0},${news} @@`, ...rows);
  }
  return out.join("\n");
}

/** What a call works on, for its row: shortened only when it is exactly a path the call names. A command is shown to the letter. */
export function callSummary(summary: string, input: unknown, cwd: string): string {
  const args = asRecord(input);
  const files = Array.isArray(args.files) ? args.files : [];
  const paths = [...[...PATH_FIELDS].map((key) => args[key]), ...files];
  const parts = summary.split(", ");
  return parts.every((part) => paths.includes(part)) ? parts.map((part) => relativeTo(cwd, part)).join(", ") : summary;
}
