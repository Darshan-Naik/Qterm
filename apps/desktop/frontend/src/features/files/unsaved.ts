import { confirm } from "@/lib/confirm";
import { setUnsaved } from "@/lib/unsavedWork";
import { UnsavedText } from "./unsavedText";

// Unsaved editor text outlives the editor: another tab in front, a tab moved to
// another pane or going back in history all drop the editor, and the edits come
// back when that file is shown again. Only closing it asks before throwing
// them away. Edits here hold off an update's restart until saved or dropped.
const texts = new UnsavedText((held) => setUnsaved("files", held));

export const stashUnsaved = (path: string, text: string) => texts.stash(path, text);
export const moveUnsaved = (from: string, to: string) => texts.move(from, to);
export const takeUnsaved = (path: string) => texts.get(path);
export const hasUnsaved = (path: string) => texts.has(path);
export const dropUnsaved = (path: string) => texts.drop(path);
/** The unsaved text of a file, from its editor when one is up. Undefined when there is none. */
export const unsavedText = (path: string) => texts.read(path);
/** An editor on screen reports its file; call the result when it goes. */
export const registerEditor = (path: string, read: () => string) => texts.open(path, read);
export const setEditorDirty = (path: string, dirty: boolean) => texts.setDirty(path, dirty);

/** Asks once before unsaved edits in these files are thrown away. True when they may be, or there are none. */
export async function confirmDiscardUnsaved(absPaths: readonly string[]): Promise<boolean> {
  const dirty = absPaths.filter(hasUnsaved);
  if (dirty.length === 0) return true;
  const what = dirty.length === 1 ? dirty[0].split("/").pop() || dirty[0] : `${dirty.length} files`;
  const ok = await confirm({
    title: `Discard unsaved changes to ${what}?`,
    confirmLabel: "Discard",
    destructive: true,
  });
  if (!ok) return false;
  for (const path of dirty) dropUnsaved(path);
  return true;
}
