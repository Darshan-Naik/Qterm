import { BarAreaView, shownBarItems, useBars, useDraggedBarItem } from "@/features/bars";
import { cn } from "@/lib/utils";

/**
 * The bar along the bottom of the window. Only there while something is kept
 * in it, so a window without such an item loses no room to it.
 */
export function WorkspaceBottomBar() {
  const bars = useBars();
  const dragging = useDraggedBarItem() !== null;
  const empty = shownBarItems(bars, "bottom-left").length + shownBarItems(bars, "bottom-right").length === 0;
  if (empty && !dragging) return null;
  return (
    <footer
      data-region="bottombar"
      onContextMenu={bars.onContextMenu}
      className={cn(
        // Wider at the ends than the title bar: the window's rounded corners cut in here.
        "select-none flex h-8 shrink-0 items-center justify-between gap-2 border-t border-border/60 bg-titlebar px-4 titlebar-no-drag [&_[data-bar-item]_button]:h-6",
        // Somewhere to drop while it is empty: laid over the workspace, so
        // picking an item up doesn't resize every terminal.
        empty && "absolute inset-x-0 bottom-0 z-40"
      )}
    >
      <BarAreaView area="bottom-left" />
      <BarAreaView area="bottom-right" />
    </footer>
  );
}
