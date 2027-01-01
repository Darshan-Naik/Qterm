import { useEffect, type RefObject } from "react";
import { focusTerminal } from "@/features/terminal/terminalEntries";
import { registerPanelFocus } from "@/lib/panelFocus";

/** What takes the keyboard in a tab, best first. Never a button: Return would press it. */
const FIELDS = [
  '[data-chat="composer"] [contenteditable="true"]',
  '[data-new-chat="input"]',
  ".monaco-editor .native-edit-context",
  // A diff's text is typed in its right side, which comes last.
  ".monaco-editor textarea.inputarea",
  "[data-tab-focus]",
];

function fieldIn(root: HTMLElement): HTMLElement | null {
  for (const selector of FIELDS) {
    const drawn = [...root.querySelectorAll<HTMLElement>(selector)].filter(
      // A tab kept behind the front one has its place, but isn't seen.
      (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden"
    );
    if (drawn.length > 0) return drawn[drawn.length - 1];
  }
  return null;
}

/** Lets the tab a pane shows be typed in as soon as it is brought forward (lib/panelFocus). */
export function useTabFocus(tabId: string, root: RefObject<HTMLElement | null>) {
  useEffect(
    () =>
      registerPanelFocus(
        tabId,
        () => {
          if (!root.current) return false;
          if (root.current.querySelector(".xterm")) {
            focusTerminal(tabId);
            return true;
          }
          const field = fieldIn(root.current);
          field?.focus();
          return !!field;
        },
        () => root.current
      ),
    [tabId, root]
  );
}
