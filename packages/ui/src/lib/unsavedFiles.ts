// Text the user typed that isn't on disk yet, and what to do about it before the
// place it was typed in goes away: a tab, a project, a worktree. Quitting asks
// the same way, from Go (app_unsaved.go), which knows every window.

export type UnsavedFile = {
  /** The file's absolute path, or a name of its own for text that isn't one. */
  key: string;
  /** Where it is, as the user knows it. */
  path: string;
};

export type UnsavedAnswer = "save" | "discard" | "cancel";

/** "auto": nobody was asked, so only what auto save covers and is safe to write is written. */
export type UnsavedAction = "auto" | "save" | "discard";

const NAMES_SHOWN = 8;

const nameOf = (path: string): string => path.split("/").pop() || path;

export function unsavedQuestion(files: readonly UnsavedFile[]): { title: string; detail: string } {
  if (files.length === 1) {
    return { title: `Save changes to “${nameOf(files[0].path)}”?`, detail: "They are lost if you don’t save them." };
  }
  const more = files.length - NAMES_SHOWN;
  return {
    title: `Save changes to ${files.length} files?`,
    detail: [...files.slice(0, NAMES_SHOWN).map((f) => f.path), ...(more > 0 ? [`and ${more} more`] : [])].join("\n"),
  };
}

/**
 * True when what held the text may go. What auto save covers is saved first, and
 * only the rest is asked about, once. A save that fails (the file changed on
 * disk, say) keeps its place open.
 */
export async function settleUnsaved({
  files,
  ask,
  apply,
}: {
  files: readonly UnsavedFile[];
  ask: (files: UnsavedFile[]) => Promise<UnsavedAnswer>;
  /** Does it, and returns the keys that still hold unsaved text. */
  apply: (keys: string[], action: UnsavedAction) => Promise<string[]>;
}): Promise<boolean> {
  let left = [...files];
  const act = async (action: UnsavedAction) => {
    const keys = new Set(await apply(left.map((f) => f.key), action));
    left = left.filter((f) => keys.has(f.key));
  };
  if (left.length > 0) await act("auto");
  if (left.length === 0) return true;
  const answer = await ask(left);
  if (answer === "cancel") return false;
  await act(answer);
  return answer === "discard" || left.length === 0;
}
