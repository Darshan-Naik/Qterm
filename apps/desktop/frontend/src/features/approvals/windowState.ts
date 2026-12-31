const OVERLAYS =
  '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-hotkey-recording]';

export const isWindowFocused = (): boolean => document.visibilityState === "visible" && document.hasFocus();

/** Whether a menu, popover or dialog is open: the keys are its own then. */
export const isOverlayOpen = (): boolean =>
  [...document.querySelectorAll<HTMLElement>(OVERLAYS)].some((el) => el.checkVisibility());
