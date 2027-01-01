import { createContext, useMemo, useRef, type SyntheticEvent } from "react";
import { confirm } from "@/lib/confirm";
import { DialogDirtyTracker } from "./dialogDirty";

const NOT_TEXT = new Set(["checkbox", "radio", "button", "submit", "reset", "file", "hidden", "image", "range", "color"]);

/** The text field an event is from. Searching isn't work to lose, so a search box is none. */
function textField(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof HTMLElement)) return null;
  const field =
    target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && !NOT_TEXT.has(target.type))
      ? target
      : target.closest<HTMLElement>('[contenteditable="true"], [contenteditable=""]');
  if (!field || field.closest("[cmdk-root], [data-dialog-search]")) return null;
  if (field instanceof HTMLInputElement) {
    if (field.type === "search" || field.parentElement?.querySelector("svg.lucide-search")) return null;
    if (/^(search|filter|find)\b/i.test(field.getAttribute("aria-label") ?? field.placeholder)) return null;
  }
  return field;
}

const readText = (el: HTMLElement) =>
  el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement
    ? el.value
    : // An empty editor may hold a zero-width space.
      (el.textContent ?? "").replace(/\u200B/g, "");

export type DialogGuard = {
  /** For the dialog's content: notes what the user types in it. */
  watch: Record<
    "onBeforeInputCapture" | "onInputCapture" | "onPasteCapture" | "onDropCapture",
    (event: SyntheticEvent) => void
  >;
  /** Asks before a half-filled form goes. True when it did, and the dialog stays for now. */
  holds: (content: HTMLElement | null) => boolean;
};

export const DialogGuardContext = createContext<DialogGuard | null>(null);

/** Keeps Escape and a click outside from dropping what was typed in a dialog. */
export function useDialogGuard({ dirty, close }: { dirty: boolean; close: () => void }): DialogGuard & { reset: () => void } {
  const latest = useRef({ dirty, close });
  latest.current = { dirty, close };

  return useMemo(() => {
    const typed = new DialogDirtyTracker<HTMLElement>();
    let asking = false;
    const before = (event: SyntheticEvent) => {
      const field = textField(event.target);
      if (field) typed.recordBaseline(field, readText(field));
    };
    return {
      watch: {
        onBeforeInputCapture: before,
        onPasteCapture: before,
        onDropCapture: before,
        onInputCapture: (event) => {
          const field = textField(event.target);
          if (field) typed.recordValue(field, readText(field));
        },
      },
      holds: (content) => {
        const unsaved =
          latest.current.dirty ||
          typed.hasUnsavedText((el) => ({ connected: !!content?.contains(el), value: readText(el) }));
        if (!unsaved) return false;
        if (asking) return true;
        asking = true;
        const focused = document.activeElement;
        void confirm({
          title: "Discard changes?",
          description: "Your edits haven't been saved.",
          confirmLabel: "Discard",
          cancelLabel: "Keep editing",
          destructive: true,
        }).then((discard) => {
          asking = false;
          if (discard) {
            typed.clear();
            latest.current.close();
          } else if (focused instanceof HTMLElement) {
            requestAnimationFrame(() => focused.focus());
          }
        });
        return true;
      },
      reset: () => typed.clear(),
    };
  }, []);
}
