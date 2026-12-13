/**
 * Pixel geometry for the sidebar's tree lines. Pure so it can be unit tested;
 * the components only turn these numbers into absolutely positioned spans.
 */

// ── Project connector ─────────────────────────────────────────────────────
// The row's icon slot (pl-2 = 8px, 18px wide) is centred 17px into the row.
// Children indent 1rem (16px), so a 1px spine at +0.5px from that edge sits
// on the same x (16.5..17.5) as the color tick in the slot. The line itself
// stays a light neutral. Project color is only the tick.
export const PROJECT_ROW_PAD_PX = 8;
export const PROJECT_ICON_PX = 18;
export const CHILDREN_INDENT_PX = 16;
/** Width of the only project-color mark. Worktrees reuse this tick. */
export const PROJECT_COLOR_TICK_PX = 2;
/** Left edge of the 1px connector on the project row, centered on the icon slot. */
export const PROJECT_ROW_RAIL_LEFT = PROJECT_ROW_PAD_PX + PROJECT_ICON_PX / 2 - 0.5;

export const TREE_SPINE_LEFT = 0.5;
export const TREE_ELBOW_TOP = 16;
export const TREE_ELBOW_WIDTH = 13;

/** Light connector. Not the project color, so the tick stays the only color cue. */
export const TREE_LINE_CLASS = "bg-foreground/30";

/** Session body padding (`px-3`) where the icon starts. */
export const SESSION_ICON_LEFT_PX = 12;

/** Worktree header is `pl-2`; its sessions add another `pl-4`. */
export const WORKTREE_GROUP_PAD_PX = 8;
export const WORKTREE_SESSIONS_PAD_PX = 16;

/**
 * Left of the worktree spine in a session row's coordinates. Negative: the
 * row sits inside the worktree's padding, to the right of the spine.
 */
export const WORKTREE_SESSION_RAIL_LEFT =
  TREE_SPINE_LEFT - WORKTREE_GROUP_PAD_PX - WORKTREE_SESSIONS_PAD_PX;

/** Elbow from a spine to just short of the session icon. */
export function railElbowWidth(railLeft: number): number {
  return Math.max(2, SESSION_ICON_LEFT_PX - railLeft - 1);
}

export type SpineBox = { left: number; top: number; height?: number; bottom?: number };

/**
 * The spine segment beside one worktree. It runs the full height so it joins
 * the next worktree. On the last one it stops at the header elbow, unless
 * that worktree's sessions are open, in which case it continues to their middle.
 */
export function worktreeSpine(index: number, count: number, continuesDown = false): SpineBox {
  if (index !== count - 1) return { left: TREE_SPINE_LEFT, top: 0, bottom: 0 };
  if (!continuesDown) return { left: TREE_SPINE_LEFT, top: 0, height: TREE_ELBOW_TOP };
  return { left: TREE_SPINE_LEFT, top: 0, bottom: 16 };
}

// ── Sub-session nesting guides ────────────────────────────────────────────
/** Indent per nesting level, wide enough that a parent's icon clears its children. */
export const INDENT_PX = 24;
/** Rows sit in a gap-1 column; lines overshoot by the gap so they read as one spine. */
export const GAP_PX = 4;

/**
 * Centre of a row's icon from the list edge: the indent, 12px of row padding,
 * then half the icon slot (14px at the root, 12px nested).
 */
export function iconCentre(depth: number): number {
  return depth * INDENT_PX + (depth > 0 ? 18 : 19);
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
