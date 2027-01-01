/** What a narrow inspector gives up, so a request's name and the filter always have room. */
export type LogLayout = {
  size: boolean;
  type: boolean;
  method: boolean;
  time: boolean;
  /** Errors only and Clear go in a menu. */
  foldActions: boolean;
  /** So does the choice between the logs. */
  foldTabs: boolean;
};

/** `width` is the inspector's, 0 before it is known. */
export function logLayout(width: number): LogLayout {
  const has = (px: number) => width === 0 || width >= px;
  return {
    size: has(540),
    foldActions: !has(480),
    type: has(440),
    method: has(340),
    foldTabs: !has(340),
    time: has(260),
  };
}
