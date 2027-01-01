import { memo, useMemo } from "react";
import { useTransitionedList } from "@/lib/viewTransition";
import type { SessionNode } from "./groupProjectSessions";
import { flattenSessionTree } from "./flattenSessionTree";
import { toggleFolded, useFoldedSet } from "./foldState";
import { glideSidebar } from "./glideSidebar";
import { SessionRow } from "./SessionRow";
import { useSidebarQuery } from "./SidebarFilter";

const onToggleFold = (id: string) => glideSidebar(() => toggleFolded(id));

/**
 * A forest of sessions as one flat column, so nesting guides from row to row
 * meet across the gap. Folded parents hide their sub-sessions. Rows coming,
 * going and moving glide; search results swap at once, on every key.
 */
export const SessionTree = memo(function SessionTree({
  roots,
  openIds,
  depth = 0,
}: {
  roots: SessionNode[];
  openIds: ReadonlySet<string>;
  /** 1 under a row of another kind, so its guides run from that row. */
  depth?: number;
}) {
  const folded = useFoldedSet();
  const searching = useSidebarQuery().length > 0;
  const next = useMemo(() => flattenSessionTree(roots, folded, depth), [roots, folded, depth]);
  const signature = useMemo(() => next.map((row) => `${row.session.id}:${row.depth}`).join("|"), [next]);
  const rows = useTransitionedList(next, signature, !searching);
  if (rows.length === 0) return null;
  return (
    <div className="flex flex-col gap-1 py-0.5">
      {rows.map((row) => (
        <SessionRow
          key={row.session.id}
          session={row.session}
          openInPane={openIds.has(row.session.id)}
          depth={row.depth}
          trail={row.trail}
          foldable={row.childCount}
          folded={row.folded}
          onToggleFold={onToggleFold}
        />
      ))}
    </div>
  );
});
