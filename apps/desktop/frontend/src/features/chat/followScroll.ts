/** How close to the bottom counts as back at it. */
export const FOLLOW_THRESHOLD_PX = 56;

type ScrollMove = {
  top: number;
  before: number;
  fromBottom: number;
  /** There was a wheel, touch, key or drag behind it. */
  byReader: boolean;
  /** The conversation is not as tall as it was at the last look. */
  resized: boolean;
};

/**
 * Whether the view keeps following new output after a scroll event.
 *
 * Any move up by the reader ends it, however small: within a margin, a slow
 * scroll up was pulled back by every new line. The page also moves by itself,
 * by any amount, as rows turn out taller or shorter than they were taken for,
 * and that doesn't count. A long move up with nothing resized is the reader's
 * too: not every way to scroll says so (the system's scroll bar, for one).
 * Our own jumps to a message let go by themselves. Coming back near the bottom
 * resumes it.
 */
export function keepsFollowing(at: ScrollMove, following: boolean): boolean {
  const movedUp = at.top < at.before - 1;
  const readers = at.byReader || (!at.resized && at.fromBottom >= FOLLOW_THRESHOLD_PX);
  if (movedUp && at.fromBottom > 1 && readers) return false;
  return following || (!movedUp && at.fromBottom < FOLLOW_THRESHOLD_PX);
}
