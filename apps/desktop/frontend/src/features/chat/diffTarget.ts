/** What git says of a file; the parts of its snapshot this goes by. */
type ChangedFile = { path: string; staged: boolean; unstaged: boolean; oldPath?: string };

/**
 * Which of a file's diffs shows a change made in the chat: the working tree's while
 * it has one there, else the staged one. Null when git has no change for it: it was
 * committed or undone since.
 */
export function diffTargetFor(
  files: readonly ChangedFile[],
  path: string
): { path: string; oldPath?: string; staged: boolean } | null {
  // The folder may sit inside its repository, and git names files from the top.
  const file = files.find((f) => f.path === path) ?? files.find((f) => f.path.endsWith(`/${path}`));
  if (!file || (!file.unstaged && !file.staged)) return null;
  return { path: file.path, oldPath: file.oldPath, staged: !file.unstaged };
}
