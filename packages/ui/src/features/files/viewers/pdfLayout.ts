// Where a PDF's pages stand in their one long column: pure, so it can be tested.

/** Above, between and below the pages. */
export const PAGE_GAP = 12;
const MAX_PAGE_WIDTH = 1100;
export const MIN_ZOOM = 0.5;
export const MAX_ZOOM = 3;

export type PageBox = { top: number; height: number };

export const clampZoom = (zoom: number): number => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));

/** A page at zoom 1 is as wide as the pane, up to what is comfortable to read. */
export function pageWidth(paneWidth: number, zoom: number): number {
  return Math.round(Math.max(0, Math.min(paneWidth - 2 * PAGE_GAP, MAX_PAGE_WIDTH)) * zoom);
}

/** `ratioOf` is a page's height for a width of 1. */
export function layoutPages(count: number, width: number, ratioOf: (index: number) => number): PageBox[] {
  const pages: PageBox[] = [];
  let top = PAGE_GAP;
  for (let i = 0; i < count; i++) {
    const height = Math.round(width * ratioOf(i));
    pages.push({ top, height });
    top += height + PAGE_GAP;
  }
  return pages;
}

export function columnHeight(pages: readonly PageBox[]): number {
  const last = pages[pages.length - 1];
  return last ? last.top + last.height + PAGE_GAP : 0;
}

/** The pages touching a stretch of the column, as [first, last]. */
export function pagesBetween(pages: readonly PageBox[], from: number, to: number): [number, number] {
  let low = 0;
  let high = pages.length - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (pages[mid].top + pages[mid].height < from) low = mid + 1;
    else high = mid;
  }
  let last = low;
  while (last + 1 < pages.length && pages[last + 1].top <= to) last++;
  return [low, last];
}

/** The page being read: the one with most of it in view, the last once at the end. */
export function pageInView(pages: readonly PageBox[], scroll: number, paneHeight: number): number {
  if (pages.length === 0) return 0;
  if (scroll > 0 && scroll + paneHeight >= columnHeight(pages) - 2) return pages.length - 1;
  const [first, last] = pagesBetween(pages, scroll, scroll + paneHeight);
  let best = first;
  let most = -1;
  for (let i = first; i <= last; i++) {
    const { top, height } = pages[i];
    const seen = Math.min(top + height, scroll + paneHeight) - Math.max(top, scroll);
    if (seen > most) {
      most = seen;
      best = i;
    }
  }
  return best;
}
