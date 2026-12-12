/**
 * Pixel geometry for the sidebar's tree lines. Pure so it can be unit tested;
 * the components only turn these numbers into absolutely positioned spans.
 */

// ── Worktree connectors ───────────────────────────────────────────────────
// Measured from the edge of a project's children block (indented 16px, pl-4).
// The project mark is centred 16px into its row, right on that edge, so the
// 1px spine starts half a pixel before it. Each worktree header is 32px tall:
// the elbow meets it at its vertical centre and stops just short of the
// header's own mark, which starts 17px in (8px inset, 8px padding, 1px of
// the 16px slot around a 14px icon).
export const TREE_SPINE_LEFT = -0.5;
export const TREE_ELBOW_TOP = 16;
export const TREE_ELBOW_WIDTH = 14;

/** A translucent wash of the project colour: the border token is too faint for a 1px line. */
export function treeLineColor(color: string): string {
  return `color-mix(in oklab, ${color} 55%, transparent)`;
}

export type SpineBox = { left: number; top: number; height?: number; bottom?: number };

/**
 * The spine segment beside one worktree. It runs the full height so it joins
 * the next worktree, except on the last one, where it stops at the elbow.
 */
export function worktreeSpine(index: number, count: number): SpineBox {
  return index === count - 1
    ? { left: TREE_SPINE_LEFT, top: 0, height: TREE_ELBOW_TOP }
    : { left: TREE_SPINE_LEFT, top: 0, bottom: 0 };
}

// ── Sub-session nesting guides ────────────────────────────────────────────
/** Indent per nesting level, wide enough that a parent's icon clears its children. */
export const INDENT_PX = 24;
/** Rows sit in a gap-0.5 column; lines overshoot by the gap so they read as one spine. */
export const GAP_PX = 2;

/**
 * Centre of a row's icon from the list edge: the indent, 10px of row padding,
 * then half the icon slot (20px at the root, 16px nested).
 */
export function iconCentre(depth: number): number {
  return depth * INDENT_PX + (depth > 0 ? 18 : 20);
}

/** A level's guide hangs under the middle of the parent's icon. */
export function guideLeft(level: number): number {
  return iconCentre(level - 1) - 0.5;
}

export type GuideSegment =
  | { kind: "pass"; left: number; top: number; height: string }
  | { kind: "own"; left: number; top: number; height: string }
  | { kind: "elbow"; left: number; top: string; width: number };

/**
 * Lines for one nested row.
 *
 * `trail` has one entry per level on the path to the row, outermost first:
 * true when the ancestor at that level has a later sibling, so its line keeps
 * running past this row. The last entry is the row itself; false means it is
 * the last child and its own line stops at the elbow.
 *
 * The elbow is left out when the row has a disclosure triangle, which sits on
 * the junction instead.
 */
export function nestingGuides(depth: number, trail: readonly boolean[], hasDisclosure: boolean): GuideSegment[] {
  if (depth <= 0) return [];
  const out: GuideSegment[] = [];
  const full = `calc(100% + ${GAP_PX * 2}px)`;
  for (let i = 0; i < depth - 1; i++) {
    if (trail[i]) out.push({ kind: "pass", left: guideLeft(i + 1), top: -GAP_PX, height: full });
  }
  const own = guideLeft(depth);
  const continues = trail[depth - 1] === true;
  out.push({
    kind: "own",
    left: own,
    top: -GAP_PX,
    height: continues ? full : `calc(50% + ${GAP_PX}px)`,
  });
  if (!hasDisclosure) {
    out.push({ kind: "elbow", left: own, top: "50%", width: depth * INDENT_PX - own });
  }
  return out;
}

/** Left edge of a row's disclosure triangle (16px wide), centred on its icon. */
export function disclosureLeft(depth: number): number {
  return iconCentre(depth) - 8;
}
