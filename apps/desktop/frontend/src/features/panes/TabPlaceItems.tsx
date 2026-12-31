import { AppWindow, Columns2, Pin, PinOff, Rows2 } from "lucide-react";
import { ContextMenuItem } from "@/components/ui/context-menu";
import { togglePanelTabPin } from "@/features/files/open";
import { undockTab } from "@/features/panels/moveTab";
import { dropSessionOnPane } from "@/lib/sessionDrag";
import type { TabStrip } from "./TabCloseItems";

/** Where a tab that isn't a session sits: beside the others, in a window of its own, or kept first. */
export function TabPlaceItems({ paneId, tabId, strip }: { paneId: string; tabId: string; strip: TabStrip }) {
  const pinned = strip.pinned.has(tabId);
  // The only tab of a pane has nothing to split from.
  const alone = strip.ids.length < 2;
  return (
    <>
      <ContextMenuItem disabled={alone} onSelect={() => void dropSessionOnPane(tabId, paneId, "right")}>
        <Columns2 className="size-3.5" />
        Split right
      </ContextMenuItem>
      <ContextMenuItem disabled={alone} onSelect={() => void dropSessionOnPane(tabId, paneId, "bottom")}>
        <Rows2 className="size-3.5" />
        Split down
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => void undockTab(tabId)}>
        <AppWindow className="size-3.5" />
        Open in new window
      </ContextMenuItem>
      <ContextMenuItem onSelect={() => togglePanelTabPin(tabId)}>
        {pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
        {pinned ? "Unpin tab" : "Pin tab"}
      </ContextMenuItem>
    </>
  );
}
