/** A token count in a few characters: 950, 12.4k, 1.2M. */
export function shortTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

/** A token count in full, grouped: 52,000. */
export function fullTokens(n: number): string {
  return n.toLocaleString("en-US");
}
