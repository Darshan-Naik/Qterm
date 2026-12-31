import { statusLetter, type GitFile, type GitSnapshot } from "../git/types.ts";

export type FolderGitMark = {
  count: number;
  tone: string;
};

export type FileTreeGitMarks = {
  files: ReadonlyMap<string, string>;
  folders: ReadonlyMap<string, FolderGitMark>;
};

export const EMPTY_GIT_MARKS: FileTreeGitMarks = {
  files: new Map(),
  folders: new Map(),
};

const TONE_PRIORITY: readonly [string, string][] = [
  ["!", "text-git-conflict"],
  ["M", "text-git-modified"],
  ["T", "text-git-modified"],
  ["D", "text-git-deleted"],
  ["R", "text-git-renamed"],
  ["C", "text-git-renamed"],
  ["A", "text-git-added"],
  ["U", "text-git-untracked"],
];

function priorityOf(letter: string): number {
  const idx = TONE_PRIORITY.findIndex(([l]) => l === letter);
  return idx >= 0 ? idx : TONE_PRIORITY.length;
}

function toneOf(priority: number): string {
  return TONE_PRIORITY[priority]?.[1] ?? "text-muted-foreground";
}

function letterOf(file: GitFile): string {
  if (file.conflicted) return "!";
  return statusLetter(file.code);
}

/**
 * Per-file git status letters and per-folder changed-file counts for the file
 * tree, scoped to `folder` (which may be a subfolder of the repository root).
 */
export function buildFileTreeGitMarks(snap: GitSnapshot | undefined, folder: string): FileTreeGitMarks {
  if (!snap?.isRepo || snap.files.length === 0) return EMPTY_GIT_MARKS;
  const root = `${snap.path.replace(/\/+$/, "")}/`;
  const own = `${folder.replace(/\/+$/, "")}/`;
  const prefix = folder && own.startsWith(root) ? own.slice(root.length) : "";

  const files = new Map<string, string>();
  const folderStats = new Map<string, { count: number; priority: number }>();

  for (const file of snap.files) {
    if (!file.path.startsWith(prefix)) continue;
    const norm = file.path.slice(prefix.length);
    if (!norm) continue;
    const letter = letterOf(file);
    const prev = files.get(norm);
    const prio = priorityOf(letter);
    if (!prev || prio < priorityOf(prev)) {
      files.set(norm, letter);
    }
    if (prev) continue;

    let slash = norm.lastIndexOf("/");
    while (slash > 0) {
      const dir = norm.slice(0, slash);
      const cur = folderStats.get(dir);
      if (cur) {
        cur.count += 1;
        if (prio < cur.priority) cur.priority = prio;
      } else {
        folderStats.set(dir, { count: 1, priority: prio });
      }
      slash = norm.lastIndexOf("/", slash - 1);
    }
  }

  const folders = new Map<string, FolderGitMark>();
  for (const [dir, stat] of folderStats) {
    folders.set(dir, { count: stat.count, tone: toneOf(stat.priority) });
  }
  return { files, folders };
}
