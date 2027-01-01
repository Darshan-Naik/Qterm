import { useRef } from "react";
import { useNarrow } from "@/lib/narrow";
import { leafInFront, leafTabs, listLeaves, useUI } from "@/store/ui";
import { OpenWorkspace } from "./OpenWorkspace";
import { PaneLeaf } from "./PaneLeaf";
import { SplitNodeView } from "./SplitNodeView";

/** The panes as they are split, or on a phone only the one in front: the tree stays as it is. */
export function SplitGrid() {
  const tree = useUI((s) => s.splitTree);
  const focusedPaneId = useUI((s) => s.focusedPaneId);
  const narrow = useNarrow();
  const leaves = listLeaves(tree);
  const shown = useRef<string | null>(null);

  if (!tree) {
    return <OpenWorkspace />;
  }

  const front = narrow ? leafInFront(tree, focusedPaneId, shown.current) : null;
  shown.current = front?.id ?? null;
  if (front) return <PaneLeaf key={front.id} paneId={front.id} sessionId={front.sessionId} tabs={leafTabs(front)} bare />;

  return (
    <div className="h-full w-full min-h-0 min-w-0 overflow-hidden">
      <SplitNodeView node={tree} />
      <span className="sr-only">{leaves.length} panes</span>
    </div>
  );
}
