import { isDirty, type TextDocument } from "./textDocument.ts";

const PAUSE_MS = 800;

/**
 * Saves a document whenever typing pauses, for text with no Save button. The
 * returned function saves what is left and stops. Text someone else changed
 * meanwhile stays unsaved until the user says which one to keep.
 */
export function saveAsTyped(doc: TextDocument, pause = PAUSE_MS): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let seen: string | null = null;
  const onChange = () => {
    const { text } = doc.getSnapshot();
    if (text === seen) return;
    seen = text;
    clearTimeout(timer);
    if (isDirty(doc.getSnapshot())) timer = setTimeout(() => void doc.save("auto"), pause);
  };
  onChange();
  const stop = doc.subscribe(onChange);
  return () => {
    stop();
    clearTimeout(timer);
    if (isDirty(doc.getSnapshot())) void doc.save("auto");
  };
}
