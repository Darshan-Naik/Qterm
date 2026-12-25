/** How close to the bottom counts as back at it. */
export const FOLLOW_THRESHOLD_PX = 56;

/**
 * Whether the view keeps following new output after a scroll event.
 *
 * New output only moves the view down, so any move up is the reader leaving,
 * however small: within a margin, a slow scroll up was pulled back by every new
 * line. Nothing else ends following, so a page that grew before the event came
 * in doesn't. Coming back near the bottom resumes it.
 */
export function keepsFollowing(at: { top: number; before: number; fromBottom: number }, following: boolean): boolean {
  const movedUp = at.top < at.before - 1;
  if (movedUp && at.fromBottom > 1) return false;
  return following || at.fromBottom < FOLLOW_THRESHOLD_PX;
}
