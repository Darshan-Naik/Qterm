import { useCallback, useMemo, useRef } from "react";
import { scopeOf, transitionIn } from "@/lib/viewTransition";
import type { SessionInfo } from "@/store/ui";
import type { SessionNode } from "./groupProjectSessions";
import { flattenSessionTree } from "./flattenSessionTree";
import { toggleFolded, useFoldedSet } from "./foldState";
import { SessionRow } from "./SessionRow";

/**
 * A forest of sessions as one flat column, so nesting guides from row to row
 * meet across the gap. Folded parents hide their sub-sessions.
 */
export function SessionTree({
  roots,
  openIds,
}: {
  roots: SessionNode[];
  openIds: Set<string>;
}) {
  const folded = useFoldedSet();
  const rows = useMemo(() => flattenSessionTree(roots, folded), [roots, folded]);
  const ref = useRef<HTMLDivElement>(null);
  // Sub-sessions fold in a glide: the rows below move rather than jump.
  const onToggleFold = useCallback(
    (id: string) => void transitionIn(scopeOf(ref.current), () => toggleFolded(id)),
    []
  );
  if (rows.length === 0) return null;
  return (
    <div ref={ref} className="flex flex-col gap-1 py-0.5">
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
}

/** Flat list helper for unbound / peek rows that are not a forest. */
export function FlatSessionList({
  sessions,
  openIds,
}: {
  sessions: SessionInfo[];
  openIds: Set<string>;
}) {
  return (
    <div className="ml-4 flex flex-col gap-1 py-0.5">
      {sessions.map((s) => (
        <SessionRow key={s.id} session={s} openInPane={openIds.has(s.id)} />
      ))}
    </div>
  );
}
