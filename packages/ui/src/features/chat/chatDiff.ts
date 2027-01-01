import type { DiffLine } from "@/features/diff";

/** One file's part of a change the agent reported. */
export type ChatDiffFile = {
  /** From the diff's own headers; absent for bare hunks. */
  path?: string;
  lines: DiffLine[];
  additions: number;
  deletions: number;
};

const HUNK = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

function headerPath(raw: string): string | undefined {
  let path = raw.trim();
  const tab = path.indexOf("\t");
  if (tab >= 0) path = path.slice(0, tab);
  if (!path || path === "/dev/null") return undefined;
  return path.replace(/^[ab]\//, "");
}

/**
 * Parses a unified diff as agents report it: one or more files, each with or
 * without `diff --git` / `---` / `+++` headers, or bare hunks.
 */
export function parseChatDiff(diff: string): ChatDiffFile[] {
  const files: ChatDiffFile[] = [];
  let file: ChatDiffFile | null = null;
  let oldNo = 0;
  let newNo = 0;
  let inHunk = false;

  const start = (path?: string): ChatDiffFile => {
    const next: ChatDiffFile = { path, lines: [], additions: 0, deletions: 0 };
    files.push(next);
    inHunk = false;
    return next;
  };

  const rows = diff.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n");
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (row.startsWith("diff --git ")) {
      const m = / b\/(.+)$/.exec(row);
      file = start(m ? headerPath(m[1]) : undefined);
      continue;
    }
    // "--- old" then "+++ new" names a file. Inside a hunk a lone "---" line
    // is a removed "--" line, so only the pair counts there.
    if (row.startsWith("--- ") && rows[i + 1]?.startsWith("+++ ")) {
      const path = headerPath(rows[i + 1].slice(4)) ?? headerPath(row.slice(4));
      if (file && file.lines.length === 0) {
        file.path = file.path ?? path;
        inHunk = false;
      } else {
        file = start(path);
      }
      i += 1;
      continue;
    }
    const hunk = HUNK.exec(row);
    if (hunk) {
      if (!file) file = start();
      oldNo = Number(hunk[1]);
      newNo = Number(hunk[2]);
      inHunk = true;
      file.lines.push({ kind: "hunk", oldNo: null, newNo: null, text: row });
      continue;
    }
    if (!file || !inHunk) continue;
    const marker = row[0];
    if (marker === "+") {
      file.lines.push({ kind: "add", oldNo: null, newNo: newNo++, text: row.slice(1) });
      file.additions += 1;
    } else if (marker === "-") {
      file.lines.push({ kind: "del", oldNo: oldNo++, newNo: null, text: row.slice(1) });
      file.deletions += 1;
    } else if (marker !== "\\") {
      // ("\ No newline at end of file" is not a line of the file.)
      file.lines.push({ kind: "context", oldNo: oldNo++, newNo: newNo++, text: row.slice(1) });
    }
  }
  return files.filter((f) => f.lines.length > 0);
}

/** Lines added and removed across a diff. */
export function diffStats(files: ChatDiffFile[]): { additions: number; deletions: number } {
  let additions = 0;
  let deletions = 0;
  for (const f of files) {
    additions += f.additions;
    deletions += f.deletions;
  }
  return { additions, deletions };
}
