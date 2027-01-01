// The rules of selecting several sidebar rows. Pure; lib/sessionSelection.ts
// applies them.

/** Live and archived rows offer different things to do, so a selection is one or the other. */
export type SelectionScope = "live" | "archived";

export type SessionSelection = {
  scope: SelectionScope;
  ids: readonly string[];
  /** Where a shift-click's range starts: the last row picked on its own. */
  anchor: string | null;
};

export const NO_SELECTION: SessionSelection = { scope: "live", ids: [], anchor: null };

export function toggled(now: SessionSelection, scope: SelectionScope, id: string): SessionSelection {
  const ids = now.scope === scope ? now.ids : [];
  return { scope, anchor: id, ids: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id] };
}

/**
 * Adds the rows from the anchor to `id`, both included, in the order they are
 * drawn. An anchor that is off screen, or in the other list, leaves just the row.
 */
export function ranged(
  now: SessionSelection,
  scope: SelectionScope,
  drawn: readonly string[],
  id: string,
  from: string | null = now.anchor
): SessionSelection {
  const ids = now.scope === scope ? now.ids : [];
  const start = from && now.scope === scope ? drawn.indexOf(from) : -1;
  const end = drawn.indexOf(id);
  const found = start !== -1 && end !== -1;
  const range = found ? drawn.slice(Math.min(start, end), Math.max(start, end) + 1) : [id];
  // The anchor stays for a real range, so a second shift-click aims it again.
  return { scope, anchor: found ? from : id, ids: [...new Set([...ids, ...range])] };
}

/**
 * Leaves out what the user no longer sees or may no longer touch: a search, a
 * fold, another grouping or a bot taking a session over. So nothing unseen is
 * archived or deleted.
 */
export function pruned(now: SessionSelection, drawn: ReadonlySet<string>): SessionSelection {
  const ids = now.ids.filter((id) => drawn.has(id));
  return ids.length === now.ids.length ? now : { ...now, ids };
}
