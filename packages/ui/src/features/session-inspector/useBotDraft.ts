import { useState, useSyncExternalStore } from "react";
import { hasBotDraft } from "@/lib/botTexts";
import { isUnsaved, subscribeUnsaved } from "@/lib/unsavedWork";

type Editing = "no" | "asked" | "kept";

/**
 * Whether a bot's text is being edited. It opens on what was typed there
 * before, and only takes the caret when the user just asked to edit.
 */
export function useBotDraft(key: string) {
  const [editing, setEditing] = useState<Editing>(() => (hasBotDraft(key) ? "kept" : "no"));
  const unsaved = useSyncExternalStore(subscribeUnsaved, () => isUnsaved(key));
  return {
    editing: editing !== "no",
    autoFocus: editing === "asked",
    unsaved,
    edit: () => setEditing("asked"),
    done: () => setEditing("no"),
    /** Folded and back, it is no longer the user's last click. */
    settle: () => setEditing((now) => (now === "asked" ? "kept" : now)),
  };
}

/** "3 lines", for a text that is folded away. */
export function linesOf(text: string): string {
  const n = text.split("\n").filter((line) => line.trim()).length;
  return n === 0 ? "Empty" : `${n} ${n === 1 ? "line" : "lines"}`;
}
