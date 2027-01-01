import { useDragResize } from "@/hooks/useDragResize";
import { cn } from "@/lib/utils";
import { PROJECT_RAIL_MAX, PROJECT_RAIL_MIN } from "@/store/defaults";
import { setProjectRailWidth, uiStore } from "@/store/ui";

/** Right edge of the project rail; saved once on release. */
export function ProjectRailResizeHandle() {
  const { onPointerDown } = useDragResize({
    axis: "x",
    direction: 1,
    min: PROJECT_RAIL_MIN,
    max: PROJECT_RAIL_MAX,
    getValue: () => uiStore.get().projectRailWidth,
    onChange: (px) => setProjectRailWidth(px),
    onEnd: (px) => setProjectRailWidth(px, true),
  });

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize project switcher"
      className={cn(
        "absolute inset-y-0 right-0 z-20 w-1 cursor-col-resize touch-none bg-transparent titlebar-no-drag",
        "hover:bg-foreground/10 active:bg-foreground/15"
      )}
      onPointerDown={onPointerDown}
    />
  );
}
