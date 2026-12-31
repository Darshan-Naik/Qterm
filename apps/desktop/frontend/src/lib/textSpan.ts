/**
 * The one stretch that differs between two texts: what to replace in the first,
 * by offset, to get the second. Null when they are the same.
 */
export function changedSpan(from: string, to: string): { start: number; end: number; text: string } | null {
  if (from === to) return null;
  const shorter = Math.min(from.length, to.length);
  let start = 0;
  while (start < shorter && from[start] === to[start]) start++;
  let tail = 0;
  while (tail < shorter - start && from[from.length - 1 - tail] === to[to.length - 1 - tail]) tail++;
  return { start, end: from.length - tail, text: to.slice(start, to.length - tail) };
}
