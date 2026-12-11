import type { SessionInfo } from "@/store/ui";
import type { SessionNode } from "./groupProjectSessions";
import { SessionRow } from "./SessionRow";

function NestedSessions({
  nodes,
  openIds,
  depth,
}: {
  nodes: SessionNode[];
  openIds: Set<string>;
  depth: number;
}) {
  if (nodes.length === 0) return null;
  return (
    <div className={depth === 0 ? "ml-4 mt-0.5 space-y-0.5" : "mt-0.5 space-y-0.5"}>
      {nodes.map((node) => (
        <div key={node.session.id}>
          <SessionRow
            session={node.session}
            openInPane={openIds.has(node.session.id)}
            depth={depth}
          />
          <NestedSessions nodes={node.children} openIds={openIds} depth={depth + 1} />
        </div>
      ))}
    </div>
  );
}

/** Renders a forest of sessions with indented sub-sessions. */
export function SessionTree({
  roots,
  openIds,
  depth = 0,
}: {
  roots: SessionNode[];
  openIds: Set<string>;
  depth?: number;
}) {
  return <NestedSessions nodes={roots} openIds={openIds} depth={depth} />;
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
    <div className="ml-4 mt-0.5 space-y-0.5">
      {sessions.map((s) => (
        <SessionRow key={s.id} session={s} openInPane={openIds.has(s.id)} />
      ))}
    </div>
  );
}
