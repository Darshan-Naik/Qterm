import type { GitFile } from "./types";

/**
 * Which of a file's diffs shows the change an edit in a chat made: the working
 * tree's when it has one there, the staged one once that change is staged. Null
 * when git shows no change for the file (committed, undone, or in a new folder
 * git lists only as a whole).
 */
export function diffTargetFor(files: readonly GitFile[], path: string): Pick<GitFile, "path" | "oldPath"> & { staged: boolean } | null {
  // Named from the repository's top, which may be above the folder worked in.
  const file = files.find((f) => f.path === path) ?? files.find((f) => f.path.endsWith(`/${path}`));
  if (!file) return null;
  return { path: file.path, oldPath: file.oldPath, staged: file.staged && !file.unstaged && !file.conflicted };
}
