import type { SessionInfo } from "../../store/types.ts";
import type { SessionNode } from "./groupProjectSessions.ts";

export type SessionTreeRow = {
  session: SessionInfo;
  depth: number;
  /** One entry per level: true where that level still has a sibling below. */
  trail: boolean[];
  /** Direct children, folded or not. */
  childCount: number;
  folded: boolean;
};

/**
 * Walk a session forest into the rows the rail draws, in order. Children of a
 * folded parent are left out; the parent keeps its child count so it can
 * still offer to unfold. `depth` is where the forest itself hangs: 1 under a row
 * of another kind.
 */
export function flattenSessionTree(
  roots: readonly SessionNode[],
  folded: ReadonlySet<string>,
  depth = 0
): SessionTreeRow[] {
  const rows: SessionTreeRow[] = [];
  const walk = (nodes: readonly SessionNode[], level: number, trail: boolean[]) => {
    nodes.forEach((node, index) => {
      const own = level > 0 ? [...trail, index < nodes.length - 1] : [];
      const isFolded = node.children.length > 0 && folded.has(node.session.id);
      rows.push({
        session: node.session,
        depth: level,
        trail: own,
        childCount: node.children.length,
        folded: isFolded,
      });
      if (!isFolded) walk(node.children, level + 1, own);
    });
  };
  walk(roots, depth, []);
  return rows;
}
