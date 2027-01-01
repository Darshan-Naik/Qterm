import { useCallback } from "react";
import { currentScope } from "@/lib/sessions";
import { leafTabs, resizeSplit, uiStore, type SplitNode } from "@/store/ui";
import { cn } from "@/lib/utils";
import { SaveLayout } from "../../../wailsjs/go/main/App";
import { PaneLeaf } from "./PaneLeaf";
import { Splitter } from "./Splitter";

export function SplitNodeView({ node }: { node: SplitNode }) {
  const onResize = useCallback(
    (delta: number) => {
      if (node.type !== "split") return;
      const tree = uiStore.get().splitTree;
      if (!tree) return;
      uiStore.set({ splitTree: resizeSplit(tree, node.id, delta) });
    },
    [node]
  );

  const onResizeEnd = useCallback(() => {
    const { splitTree } = uiStore.get();
    if (!splitTree) return;
    void SaveLayout(currentScope(), splitTree as any);
  }, []);

  if (node.type === "leaf") {
    return <PaneLeaf paneId={node.id} sessionId={node.sessionId} tabs={leafTabs(node)} />;
  }

  const horizontal = node.direction === "horizontal";
  return (
    <div className={cn("flex h-full w-full min-h-0 min-w-0", horizontal ? "flex-row" : "flex-col")}>
      <div
        className="min-h-0 min-w-0 overflow-hidden"
        style={{
          flexBasis: `${node.size * 100}%`,
          flexGrow: 0,
          flexShrink: 0,
          ...(horizontal ? { height: "100%" } : { width: "100%" }),
        }}
      >
        <SplitNodeView node={node.children[0]} />
      </div>
      <Splitter direction={node.direction} onDrag={onResize} onDragEnd={onResizeEnd} />
      <div
        className="min-h-0 min-w-0 flex-1 overflow-hidden"
        style={horizontal ? { height: "100%" } : { width: "100%" }}
      >
        <SplitNodeView node={node.children[1]} />
      </div>
    </div>
  );
}
