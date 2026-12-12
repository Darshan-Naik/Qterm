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
