export type DiffLineKind = "context" | "add" | "del" | "hunk";

export type DiffLine = {
  kind: DiffLineKind;
  oldNo: number | null;
  newNo: number | null;
  text: string;
};

export type DiffFileStatus = "added" | "deleted" | "renamed" | "modified";

export type DiffFile = {
  path: string;
  oldPath?: string;
  status: DiffFileStatus;
  binary: boolean;
  additions: number;
  deletions: number;
  lines: DiffLine[];
};

function cleanPath(raw: string): string {
  let path = raw.trim();
  if (path.startsWith('"') && path.endsWith('"')) path = path.slice(1, -1);
  const tab = path.indexOf("\t");
  if (tab >= 0) path = path.slice(0, tab);
  return path.replace(/^[ab]\//, "");
}

const HUNK_HEADER = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

function parseFile(chunk: string): DiffFile | null {
  const rows = chunk.split("\n");
  const file: DiffFile = {
    path: "",
    status: "modified",
    binary: false,
    additions: 0,
    deletions: 0,
    lines: [],
  };

  const header = /^diff --git (.+?) (?:"?b\/)(.+)$/.exec(rows[0] ?? "");
  if (header) file.path = cleanPath(`b/${header[2]}`);

  let index = 1;
  for (; index < rows.length; index++) {
    const row = rows[index];
    if (row.startsWith("@@")) break;
    if (row.startsWith("new file mode")) file.status = "added";
    else if (row.startsWith("deleted file mode")) file.status = "deleted";
    else if (row.startsWith("rename from ")) {
      file.status = "renamed";
      file.oldPath = cleanPath(row.slice("rename from ".length));
    } else if (row.startsWith("rename to ")) {
      file.path = cleanPath(row.slice("rename to ".length));
    } else if (row.startsWith("Binary files") || row.startsWith("GIT binary patch")) {
      file.binary = true;
    } else if (row.startsWith("--- ") && row !== "--- /dev/null" && file.status === "deleted") {
      file.path = cleanPath(row.slice(4));
    } else if (row.startsWith("+++ ") && row !== "+++ /dev/null") {
      file.path = cleanPath(row.slice(4));
    }
  }
  if (!file.path) return null;

  let oldNo = 0;
  let newNo = 0;
  for (; index < rows.length; index++) {
    const row = rows[index];
    const hunk = HUNK_HEADER.exec(row);
    if (hunk) {
      oldNo = Number(hunk[1]);
      newNo = Number(hunk[2]);
      file.lines.push({ kind: "hunk", oldNo: null, newNo: null, text: row });
      continue;
    }
    const marker = row[0];
    if (marker === "+") {
      file.lines.push({ kind: "add", oldNo: null, newNo: newNo++, text: row.slice(1) });
      file.additions++;
    } else if (marker === "-") {
      file.lines.push({ kind: "del", oldNo: oldNo++, newNo: null, text: row.slice(1) });
      file.deletions++;
    } else if (marker === " ") {
      file.lines.push({ kind: "context", oldNo: oldNo++, newNo: newNo++, text: row.slice(1) });
    }
  }
  return file;
}

export function parseDiff(patch: string): DiffFile[] {
  const files: DiffFile[] = [];
  const chunks = patch.split(/^(?=diff --git )/m);
  for (const chunk of chunks) {
    if (!chunk.startsWith("diff --git ")) continue;
    const file = parseFile(chunk);
    if (file) files.push(file);
  }
  return files;
}

function sameFile(a: DiffFile, b: DiffFile): boolean {
  return (
    a.path === b.path &&
    a.oldPath === b.oldPath &&
    a.status === b.status &&
    a.binary === b.binary &&
    a.additions === b.additions &&
    a.deletions === b.deletions &&
    a.lines.length === b.lines.length &&
    a.lines.every((line, i) => {
      const other = b.lines[i];
      return (
        line.kind === other.kind &&
        line.text === other.text &&
        line.oldNo === other.oldNo &&
        line.newNo === other.newNo
      );
    })
  );
}

export function reuseUnchanged(before: DiffFile[] | null | undefined, next: DiffFile[]): DiffFile[] {
  if (!before || before.length === 0) return next;
  const byPath = new Map(before.map((file) => [file.path, file]));
  return next.map((file) => {
    const was = byPath.get(file.path);
    return was && sameFile(was, file) ? was : file;
  });
}
