/** The last answer of one hook's selector. */
export type Selection<S, T> = { state: S; select: (state: S) => T; value: T };

/**
 * Runs `select` unless both the state and the selector are the ones of the last
 * answer. A selector that closes over a prop is a new one each render: reusing
 * the answer of the old one would show the previous prop's value. An equal
 * answer keeps its reference, so nothing downstream re-renders for it.
 */
export function selectOnce<S, T>(
  last: Selection<S, T> | null,
  state: S,
  select: (state: S) => T,
  isEqual: (a: T, b: T) => boolean = Object.is
): Selection<S, T> {
  if (last && Object.is(last.state, state) && last.select === select) return last;
  const value = select(state);
  return { state, select, value: last && isEqual(last.value, value) ? last.value : value };
}
