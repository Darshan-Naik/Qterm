// What the title bar folds into its overflow menu when the window is narrow or
// zoomed in, so the breadcrumb and the sidebar buttons are never cut. Pure.

export type BarItemWidth = { id: string; width: number };

export type TitleBarSpace = {
  /** Inside the bar's own padding. */
  available: number;
  /** The left end's fixed part: the traffic lights' room and the sidebar button. */
  left: number;
  /** Back and forward. */
  nav: number;
  /** The right end's fixed part: the tools button, and Update when it shows. */
  right: number;
  leftItems: readonly BarItemWidth[];
  rightItems: readonly BarItemWidth[];
};

export type TitleBarOverflow = { ids: string[]; hideNav: boolean };

const ITEM_GAP = 4;
/** The two gaps between the bar's three columns. */
const COLUMN_GAPS = 24;
const MENU_BUTTON = 32;
const BREADCRUMB_MIN = 220;
/** Below this the breadcrumb takes what is left, down to a word or so. */
const TINY_BAR = 460;

const NOTHING: TitleBarOverflow = { ids: [], hideNav: false };

/**
 * Folds from the inside out, always in the same order: the right end's items, the
 * left end's, and back and forward last. An item with no width draws nothing.
 */
export function titleBarOverflow(space: TitleBarSpace): TitleBarOverflow {
  const { available, left, nav, right } = space;
  if (available <= 0) return NOTHING;
  const fixed = left + right + COLUMN_GAPS;
  const breadcrumb =
    available < TINY_BAR ? Math.min(120, Math.max(60, available - fixed - MENU_BUTTON)) : BREADCRUMB_MIN;
  const drawn = [
    ...space.rightItems.filter((item) => item.width > 0),
    ...space.leftItems.filter((item) => item.width > 0).reverse(),
  ];
  let used = fixed + nav + breadcrumb + drawn.reduce((sum, item) => sum + item.width + ITEM_GAP, 0);
  if (used <= available) return NOTHING;

  used += MENU_BUTTON;
  const ids: string[] = [];
  for (const item of drawn) {
    if (used <= available) break;
    ids.push(item.id);
    used -= item.width + ITEM_GAP;
  }
  return { ids, hideNav: used > available && nav > 0 };
}
