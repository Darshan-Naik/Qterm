import { ExtensionBarItems, useShownBarItems } from "@/features/extensions";

/**
 * The bar along the bottom of the window belongs to app extensions alone: it
 * is only there while one of them has something showing in it.
 */
export function WorkspaceBottomBar() {
  const items = useShownBarItems("bottomBar");
  if (items.length === 0) return null;
  const left = items.filter((i) => i.item.align !== "right");
  const right = items.filter((i) => i.item.align === "right");
  return (
    <footer
      data-region="bottombar"
      className="flex h-7 shrink-0 items-center justify-between gap-2 border-t border-border/60 bg-titlebar px-2 titlebar-no-drag"
    >
      <div className="flex min-w-0 items-center gap-1 overflow-hidden">
        <ExtensionBarItems items={left} side="top" align="start" />
      </div>
      <div className="flex min-w-0 items-center gap-1">
        <ExtensionBarItems items={right} side="top" align="end" />
      </div>
    </footer>
  );
}
