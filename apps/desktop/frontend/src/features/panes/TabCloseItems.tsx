import { ChevronsRight, Layers, X, XCircle } from "lucide-react";
import { ContextMenuItem } from "@/components/ui/context-menu";
import { TerminalShortcuts } from "@/lib/menuShortcuts";
import { closeAllTabsInPane, closeOtherTabs, closeTab, closeTabsToRight } from "@/lib/panes";

/** The ways to close tabs from one tab's menu, whatever the tab shows. */
export function TabCloseItems({
  paneId,
  tabId,
  tabIndex,
  tabCount,
}: {
  paneId: string;
  tabId: string;
  tabIndex: number;
  tabCount: number;
}) {
  return (
    <>
      <ContextMenuItem
        shortcut={TerminalShortcuts.close.label}
        onClick={() => void closeTab(paneId, tabId)}
      >
        <X className="size-3.5 opacity-70" />
        Close tab
      </ContextMenuItem>
      {tabCount > 1 ? (
        <>
          <ContextMenuItem onClick={() => void closeOtherTabs(paneId, tabId)}>
            <XCircle className="size-3.5 opacity-70" />
            Close other tabs
          </ContextMenuItem>
          {tabIndex < tabCount - 1 ? (
            <ContextMenuItem onClick={() => void closeTabsToRight(paneId, tabId)}>
              <ChevronsRight className="size-3.5 opacity-70" />
              Close tabs to the right
            </ContextMenuItem>
          ) : null}
          <ContextMenuItem onClick={() => void closeAllTabsInPane(paneId)}>
            <Layers className="size-3.5 opacity-70" />
            Close all tabs
          </ContextMenuItem>
        </>
      ) : null}
    </>
  );
}
