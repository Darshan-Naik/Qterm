import { Columns2, Rows2 } from "lucide-react";
import { ContextMenuItem } from "@/components/ui/context-menu";
import { dropSessionOnPane } from "@/lib/sessionDrag";
import { leafTabs, listLeaves, uiStore } from "@/store/ui";

/** Moves a tab out beside the others of its pane, whatever it shows. */
export function SplitTabItems({ paneId, tabId }: { paneId: string; tabId: string }) {
  const pane = listLeaves(uiStore.get().splitTree).find((leaf) => leaf.id === paneId);
  // The only tab of a pane has nothing to split from.
  const alone = !pane || leafTabs(pane).length < 2;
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
    </>
  );
}
