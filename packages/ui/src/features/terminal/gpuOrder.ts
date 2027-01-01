// Which terminals hold a GPU renderer, least recently shown first. Pure, so
// the cap can be tested without a canvas.

/** Move `id` to the most recent end and name the ones past `cap`. */
export function markShown(order: readonly string[], id: string, cap: number): { order: string[]; evicted: string[] } {
  const next = [...order.filter((x) => x !== id), id];
  const over = Math.max(0, next.length - Math.max(1, cap));
  return { order: next.slice(over), evicted: next.slice(0, over) };
}
