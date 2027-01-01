export type HintText = { text: string; keys: string | null };

const SHORTCUT = /^([\s\S]*?)\s*\(([⌘⌥⇧⌃↵⏎⌫⎋⇥↑↓←→A-Za-z0-9+,./\\[\]\- ]*[⌘⌥⇧⌃↵⏎⌫⎋⇥][^)]*|Esc)\)$/;

/** A title's words, and the shortcut in brackets at its end: "Search (⌘K)". */
export function splitHint(title: string): HintText {
  const match = SHORTCUT.exec(title);
  return match ? { text: match[1], keys: match[2] } : { text: title, keys: null };
}

/** A title with a shortcut to draw after it. */
export const withKeys = (title: string, keys?: string) => (keys ? `${title} (${keys})` : title);

/** What an element says of itself. One with `data-truncate-title` only does while its text is cut off. */
export function hintOf(el: HTMLElement): string | null {
  // A frame's `title` names it; it isn't a hint.
  if (el.matches("iframe")) return null;
  const title = el.title.trim();
  if (title) return title;
  const cut = el.dataset.truncateTitle?.trim();
  return cut && el.scrollWidth > el.clientWidth ? cut : null;
}

export function hintedFrom(target: EventTarget | null): HTMLElement | null {
  let node: Element | null = target instanceof Element ? target : null;
  while (node) {
    const found: HTMLElement | null = node.closest<HTMLElement>("[title], [data-truncate-title]");
    if (!found) return null;
    if (hintOf(found)) return found;
    node = found.parentElement;
  }
  return null;
}
