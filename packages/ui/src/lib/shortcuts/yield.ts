import type { ShortcutId } from "./types.ts";

export type ShortcutYieldContext = {
  id: ShortcutId;
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  inTerminal: boolean;
  inMonaco: boolean;
  inMonacoFind: boolean;
  inTextField: boolean;
};

/**
 * Shortcuts whose default chord is also a native editing or terminal key yield
 * while focus is inside the control that owns it.
 */
export function shortcutYieldsToFocus(ctx: ShortcutYieldContext): boolean {
  // ⌘K clears the terminal while it has focus, whatever it opens elsewhere.
  if (
    (ctx.id === "commandPalette" || ctx.id === "searchSessions") &&
    ctx.metaKey &&
    !ctx.ctrlKey &&
    !ctx.shiftKey &&
    !ctx.altKey &&
    ctx.key.toLowerCase() === "k" &&
    ctx.inTerminal
  ) {
    return true;
  }

  // ⌥← / ⌥→ move by word in text fields, editors, and shells.
  if (
    (ctx.id === "navigateBack" || ctx.id === "navigateForward") &&
    ctx.altKey &&
    !ctx.metaKey &&
    !ctx.ctrlKey &&
    !ctx.shiftKey &&
    (ctx.key === "ArrowLeft" || ctx.key === "ArrowRight") &&
    (ctx.inTextField || ctx.inMonaco || ctx.inTerminal)
  ) {
    return true;
  }

  // Monaco owns ⌘/ (toggle line comment) and ⌘⌥F (find and replace).
  if ((ctx.id === "openShortcuts" || ctx.id === "sidebarSearch") && ctx.inMonaco) {
    return true;
  }

  // While Monaco's find bar is open, ⌘⇧G steps to the previous match.
  if (ctx.id === "gitToolkit" && ctx.inMonacoFind) {
    return true;
  }

  return false;
}
