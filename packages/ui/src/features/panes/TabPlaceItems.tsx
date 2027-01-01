import { inMacApp } from "@/engine/link";
import { AppWindow, Pin, PinOff } from "lucide-react";
import { ContextMenuItem } from "@/components/ui/context-menu";
import { togglePanelTabPin } from "@/features/files/open";
import { undockTab } from "@/features/panels/moveTab";
import { SplitTabItems } from "./SplitTabItems";
import type { TabStrip } from "./TabCloseItems";

/** Where a tab that isn't a session sits: beside the others, in a window of its own, or kept first. */
export function TabPlaceItems({ paneId, tabId, strip }: { paneId: string; tabId: string; strip: TabStrip }) {
  const pinned = strip.pinned.has(tabId);
  return (
    <>
      <SplitTabItems paneId={paneId} tabId={tabId} />
      {inMacApp() ? (
        <ContextMenuItem onSelect={() => void undockTab(tabId)}>
          <AppWindow className="size-3.5" />
          Open in new window
        </ContextMenuItem>
      ) : null}
      <ContextMenuItem onSelect={() => togglePanelTabPin(tabId)}>
        {pinned ? <PinOff className="size-3.5" /> : <Pin className="size-3.5" />}
        {pinned ? "Unpin tab" : "Pin tab"}
      </ContextMenuItem>
    </>
  );
}
