// How everything that floats looks and moves, said once: a dropdown, a context
// menu and a popover are the same thing opened in different ways.

export const FLOATING = "rounded-lg border border-border bg-popover text-popover-foreground shadow-menu outline-none";

/** What a menu is placed by. The look is on what it holds, which the app's zoom scales. */
const PLACED = "z-[60] flex flex-col bg-transparent p-0 shadow-none outline-none";
export const MENU_PLACED = `motion-menu ${PLACED}`;
export const POPOVER_PLACED = `motion-popover ${PLACED}`;

export const MENU_POPUP = `relative min-h-0 min-w-[11rem] overflow-y-auto overflow-x-hidden overscroll-contain p-1 ${FLOATING}`;

// The highlight behind an item is MenuHighlightOverlay's, so an item only
// changes its text.
export const MENU_ITEM =
  "relative flex min-h-7 select-none items-center gap-2 rounded-md px-2 py-1 text-sm outline-none transition-colors focus:text-accent-foreground data-[state=open]:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-45";

/** For what can't be taken back. */
export const MENU_ITEM_DANGER = "text-destructive focus:text-destructive";

export const MENU_LABEL = "px-2 pb-1 pt-1.5 text-meta font-medium text-muted-foreground";
export const MENU_SEPARATOR = "-mx-1 my-1 h-px bg-border/60";
export const MENU_SHORTCUT = "ml-auto pointer-coarse:hidden shrink-0 pl-4 text-meta tracking-wide text-muted-foreground";
export const MENU_CHEVRON = "ml-auto size-3.5 shrink-0 opacity-50";

export type MenuTone = "default" | "danger";

/** A tooltip: HintLayer's, and one that holds more than words. */
export const HINT_LOOK =
  "rounded-md border border-border bg-popover px-2 py-1 text-meta text-popover-foreground shadow-menu";

/** What takes text or a choice in a form. */
export const FIELD =
  "rounded-md border border-input bg-transparent text-foreground transition-[border-color] placeholder:text-muted-foreground/70 focus-ring focus-visible:border-ring/70 disabled:cursor-not-allowed disabled:opacity-45";
