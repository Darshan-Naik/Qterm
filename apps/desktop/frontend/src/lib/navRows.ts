// The arrow keys through a list whose rows hold controls of their own (fold,
// archive, a pull request): each row marks the one the keys stop at with
// data-nav-row. They move the focus and open nothing; Enter does that.

/** What a row that isn't already ringed wears while the keyboard is on it. */
export const NAV_ROW_FOCUS =
  "rounded-md outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";

/**
 * The row a key goes to from row `at` of `count`, or null when it isn't one of
 * these keys. The ends hold. `at` is -1 from above the first row.
 */
export function rowStep(key: string, at: number, count: number): number | null {
  if (count === 0) return null;
  switch (key) {
    case "ArrowDown":
      return Math.min(count - 1, at + 1);
    case "ArrowUp":
      return Math.max(0, at - 1);
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return null;
  }
}

/** The rows on screen, top to bottom. One folded away has no box. */
export function navRows(list: HTMLElement): HTMLElement[] {
  return [...list.querySelectorAll<HTMLElement>("[data-nav-row]")].filter((el) => el.getClientRects().length > 0);
}

/** The row `el` is, or is in, or comes after: a row's own controls count as it. */
export function rowAt(rows: readonly HTMLElement[], el: Element): number {
  return rows.findLastIndex(
    (row) => row.contains(el) || !!(row.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)
  );
}
