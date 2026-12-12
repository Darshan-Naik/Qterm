import type { ReactNode } from "react";
import type { SessionNode, WorktreeBucket } from "./groupProjectSessions";
import { PROJECT_TREE_RAIL_PX } from "./sidebarLayout";
import { SessionRow } from "./SessionRow";
import { WorktreeGroup } from "./WorktreeGroup";

const RAIL = "pointer-events-none absolute bg-sidebar-foreground/60";

function railStyle() {
  return { left: PROJECT_TREE_RAIL_PX };
}

/** One tree row: vertical connector through the row, elbow into the label. */
function TreeItem({
  last,
  row,
  nested,
}: {
  last: boolean;
  row: ReactNode;
  nested?: ReactNode;
}) {
  return (
    <div className="relative">
      {!last ? (
        <span aria-hidden className={`${RAIL} bottom-0 top-0 w-px`} style={railStyle()} />
      ) : null}
      <div className="relative">
        {last ? (
          <span aria-hidden className={`${RAIL} top-0 h-1/2 w-px`} style={railStyle()} />
        ) : null}
        <span aria-hidden className={`${RAIL} top-1/2 h-px w-2`} style={railStyle()} />
        <div className="min-w-0 pl-2.5">{row}</div>
      </div>
      {nested ? <div className="pl-2.5">{nested}</div> : null}
    </div>
  );
}

function SessionNodes({
  nodes,
  openIds,
}: {
  nodes: SessionNode[];
  openIds: Set<string>;
}) {
  return nodes.map((node, index) => (
    <TreeItem
      key={node.session.id}
      last={index === nodes.length - 1}
      row={<SessionRow session={node.session} openInPane={openIds.has(node.session.id)} />}
      nested={
        node.children.length > 0 ? (
          <SessionNodes nodes={node.children} openIds={openIds} />
        ) : null
      }
    />
  ));
}

/** Project children: sessions, then worktrees, on one connector from the project row. */
export function ProjectSessionList({
  roots,
  worktrees,
  openIds,
  accent,
  trailing,
}: {
  roots: SessionNode[];
  worktrees: WorktreeBucket[];
  openIds: Set<string>;
  accent: string;
  trailing?: ReactNode;
}) {
  const afterRoots = worktrees.length + (trailing ? 1 : 0);
  const items: ReactNode[] = [];

  roots.forEach((node, index) => {
    const last = afterRoots === 0 && index === roots.length - 1;
    items.push(
      <TreeItem
        key={node.session.id}
        last={last}
        row={<SessionRow session={node.session} openInPane={openIds.has(node.session.id)} />}
        nested={
          node.children.length > 0 ? (
            <SessionNodes nodes={node.children} openIds={openIds} />
          ) : null
        }
      />
    );
  });

  worktrees.forEach((wt, index) => {
    const last = !trailing && index === worktrees.length - 1;
    items.push(
      <TreeItem
        key={wt.cwd}
        last={last}
        row={<WorktreeGroup label={wt.label} path={wt.cwd} accent={accent} />}
        nested={
          wt.roots.length > 0 ? <SessionNodes nodes={wt.roots} openIds={openIds} /> : null
        }
      />
    );
  });

  if (trailing) {
    items.push(
      <TreeItem key="trailing" last row={trailing} />
    );
  }

  if (items.length === 0) return null;

  return <div className="relative">{items}</div>;
}

/** Renders a forest of sessions with indented sub-sessions. */
export function SessionTree({
  roots,
  openIds,
}: {
  roots: SessionNode[];
  openIds: Set<string>;
}) {
  if (roots.length === 0) return null;
  return (
    <ProjectSessionList
      roots={roots}
      worktrees={[]}
      openIds={openIds}
      accent="transparent"
    />
  );
}
