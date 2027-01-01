// More than this at once is history being read back, not something just said.
const MAX_AT_ONCE = 3;

/**
 * Of a conversation's rows, those that were just said: at its end, after every
 * row there already was.
 */
export function justArrived(known: ReadonlySet<string>, keys: readonly string[]): string[] {
  let from = keys.length;
  while (from > 0 && !known.has(keys[from - 1])) from--;
  return keys.length - from > MAX_AT_ONCE ? [] : keys.slice(from);
}
