import { ChevronsRight, Layers, X, XCircle } from "lucide-react";
import { ContextMenuItem } from "@/components/ui/context-menu";
import { TerminalShortcuts } from "@/lib/menuShortcuts";
import { closeAllTabsInPane, closeOtherTabs, closeTab, closeTabsToRight } from "@/lib/panes";

/** A pane's tabs from left to right, and those the ways to close several leave alone. */
export type TabStrip = { ids: readonly string[]; pinned: ReadonlySet<string> };

/** The ways to close tabs from one tab's menu, whatever the tab shows. */
export function TabCloseItems({ paneId, tabId, strip }: { paneId: string; tabId: string; strip: TabStrip }) {
  const closes = (ids: readonly string[]) => ids.some((id) => !strip.pinned.has(id));
  return (
    <>
      <ContextMenuItem shortcut={TerminalShortcuts.close.label} onClick={() => void closeTab(paneId, tabId)}>
        <X className="size-3.5" />
        Close
      </ContextMenuItem>
      <ContextMenuItem
        disabled={!closes(strip.ids.filter((id) => id !== tabId))}
        onClick={() => void closeOtherTabs(paneId, tabId)}
      >
        <XCircle className="size-3.5" />
        Close others
      </ContextMenuItem>
      <ContextMenuItem
        disabled={!closes(strip.ids.slice(strip.ids.indexOf(tabId) + 1))}
        onClick={() => void closeTabsToRight(paneId, tabId)}
      >
        <ChevronsRight className="size-3.5" />
        Close to the right
      </ContextMenuItem>
      <ContextMenuItem disabled={!closes(strip.ids)} onClick={() => void closeAllTabsInPane(paneId)}>
        <Layers className="size-3.5" />
        Close all
      </ContextMenuItem>
    </>
  );
}
