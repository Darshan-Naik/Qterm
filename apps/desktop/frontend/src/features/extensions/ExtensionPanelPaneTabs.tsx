import { useMemo } from "react";
import { PaneTitle } from "@/features/panes/PaneTitle";
import { TabFrame } from "@/features/panes/TabFrame";
import { useTabColors } from "@/features/panes/useTabColors";
import { pinnedFirst, selectPaneTab } from "@/lib/panes";
import { leafTabs, listLeaves, useUI } from "@/store/ui";

/**
 * The tabs of the pane an extension's panel lies over, in the panel's own strip:
 * all of them stay in reach, and picking one brings the panes back.
 */
export function ExtensionPanelPaneTabs() {
  const splitTree = useUI((s) => s.splitTree);
  const focusedPaneId = useUI((s) => s.focusedPaneId);
  const previewSessionId = useUI((s) => s.previewSessionId);
  const sessions = useUI((s) => s.sessions);
  const tabStates = useUI((s) => s.tabStates);

  // The pane whose own strip carries the extension tabs.
  const pane = useMemo(() => {
    const leaves = listLeaves(splitTree);
    return leaves.find((l) => l.id === focusedPaneId) ?? leaves[0] ?? null;
  }, [splitTree, focusedPaneId]);
  const tabs = useMemo(() => (pane ? leafTabs(pane) : []), [pane]);
  const colors = useTabColors(tabs);
  if (!pane) return null;

  return (
    <>
      {pinnedFirst(tabs, sessions, tabStates).ordered.map((tabId, index) => (
        <TabFrame
          key={tabId}
          front={false}
          lit={false}
          first={index === 0}
          color={colors.get(tabId)}
          onSelect={() => selectPaneTab(pane.id, tabId)}
        >
          <PaneTitle sessionId={tabId} italic={previewSessionId === tabId} />
        </TabFrame>
      ))}
    </>
  );
}
