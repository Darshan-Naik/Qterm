/** Where WebKit's own menu is of use: spelling, copy and paste. */
const EDITABLE = "input, textarea, [contenteditable=''], [contenteditable=true]";

/**
 * WebKit's own menu offers to reload the page, which is no use in an app. It
 * stays for text: a field, or words the user has selected. Our own menus call
 * preventDefault() when they open, so they are left alone.
 */
export function disableNativeContextMenu() {
  document.addEventListener("contextmenu", (e) => {
    // One raised by the page (lib/longPress) has no menu of WebKit's behind it.
    if (e.defaultPrevented || !e.isTrusted) return;
    const target = e.target as Element | null;
    // The terminal draws on a canvas over a field of its own.
    const inTerminal = !!target?.closest(".xterm-screen, .xterm-viewport, canvas");
    const text = !!target?.closest(EDITABLE) || !!window.getSelection()?.toString();
    if (inTerminal || !text) e.preventDefault();
  });
}
