/** Moves the focus through a column of buttons with the arrow keys, round from one end to the other. */
export function moveFocus(list: HTMLElement, selector: string, key: string): HTMLElement | null {
  const all = [...list.querySelectorAll<HTMLElement>(selector)];
  if (all.length === 0) return null;
  const at = Math.max(0, all.indexOf(document.activeElement as HTMLElement));
  const to =
    key === "ArrowDown" ? at + 1 : key === "ArrowUp" ? at - 1 : key === "Home" ? 0 : key === "End" ? all.length - 1 : null;
  if (to === null) return null;
  const next = all[(to + all.length) % all.length];
  next.focus();
  return next;
}
