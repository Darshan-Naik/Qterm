import { isDirty, type TextDocument } from "./textDocument.ts";
import type { UnsavedAction } from "./unsavedFiles.ts";
import { clearUnsavedText, setUnsavedText } from "./unsavedWork.ts";

export type TrackOptions = {
  key: string;
  /** What the user is told is unsaved. */
  path: string;
  /** Whether auto save covers it now. Text with a Save button of its own is asked about instead. */
  autoSaves?: () => boolean;
  reveal?: () => void;
};

/**
 * Lists a document with the window's unsaved work for as long as it holds any,
 * from the keystroke on. The returned function stops that.
 */
export function trackDocument(doc: TextDocument, { key, path, autoSaves, reveal }: TrackOptions): () => void {
  const apply = async (action: UnsavedAction): Promise<boolean> => {
    if (action === "discard") {
      doc.revert();
      return true;
    }
    if (action === "auto" && !autoSaves?.()) return false;
    // What was typed while it was being written is still unsaved.
    return (await doc.save(action)) && !isDirty(doc.getSnapshot());
  };
  let listed = false;
  const sync = () => {
    const dirty = isDirty(doc.getSnapshot());
    if (dirty === listed) return;
    listed = dirty;
    if (dirty) setUnsavedText({ key, path, apply, reveal });
    else clearUnsavedText(key);
  };
  sync();
  const stop = doc.subscribe(sync);
  return () => {
    stop();
    if (listed) clearUnsavedText(key);
  };
}
