/** How close to the bottom counts as back at it. */
export const FOLLOW_THRESHOLD_PX = 56;

type ScrollMove = {
  top: number;
  before: number;
  fromBottom: number;
  /** There was a wheel, touch, key or drag behind it. */
  byReader: boolean;
};

/**
 * Whether the view keeps following new output after a scroll event.
 *
 * Any move up by the reader ends it, however small: within a margin, a slow
 * scroll up was pulled back by every new line. The page also moves by itself,
 * a few pixels as one line takes another's place, and that doesn't count; a
 * jump further than that is one of ours to a message, and does. Coming back
 * near the bottom resumes it.
 */
export function keepsFollowing(at: ScrollMove, following: boolean): boolean {
  const movedUp = at.top < at.before - 1;
  if (movedUp && at.fromBottom > 1 && (at.byReader || at.fromBottom >= FOLLOW_THRESHOLD_PX)) return false;
  return following || (!movedUp && at.fromBottom < FOLLOW_THRESHOLD_PX);
}
