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
 * still offer to unfold.
 */
export function flattenSessionTree(
  roots: readonly SessionNode[],
  folded: ReadonlySet<string>
): SessionTreeRow[] {
  const rows: SessionTreeRow[] = [];
  const walk = (nodes: readonly SessionNode[], depth: number, trail: boolean[]) => {
    nodes.forEach((node, index) => {
      const own = depth > 0 ? [...trail, index < nodes.length - 1] : [];
      const isFolded = node.children.length > 0 && folded.has(node.session.id);
      rows.push({
        session: node.session,
        depth,
        trail: own,
        childCount: node.children.length,
        folded: isFolded,
      });
      if (!isFolded) walk(node.children, depth + 1, own);
    });
  };
  walk(roots, 0, []);
  return rows;
}
