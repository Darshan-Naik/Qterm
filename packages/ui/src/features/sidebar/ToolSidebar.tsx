import { AnimatePresence, motion } from "motion/react";
import { useDragResize } from "@/hooks/useDragResize";
import { useLayoutSlide } from "@/hooks/useLayoutSlide";
import { writeDevice } from "@/lib/deviceStore";
import { move, quick, useMotionLevel } from "@/lib/motion";
import { useNarrow } from "@/lib/narrow";
import { cn } from "@/lib/utils";
import { TOOLS_WIDTH_KEY, TOOLS_WIDTH_MAX, TOOLS_WIDTH_MIN } from "@/store/defaults";
import { uiStore, useUI } from "@/store/ui";
import { ExtensionSidebarBlocks } from "@/features/extensions";
import { ToolPanelHost } from "./ToolPanelHost";
import { ToolPanelTabs } from "./ToolPanelTabs";

function maxWidth(): number {
  return Math.max(TOOLS_WIDTH_MIN, Math.min(TOOLS_WIDTH_MAX, Math.floor(window.innerWidth * 0.55)));
}

/** Single right tools panel (files / git / session / extensions), resizable; it comes back as it was left. On a phone it is a page of its own. */
export function ToolSidebar() {
  const view = useUI((s) => s.sidebarView);
  const width = useUI((s) => s.toolsWidth);
  const shown = useUI((s) => s.sidebars.right !== "hidden");
  const drawer = useUI((s) => s.sidebars.rightFloats);
  const narrow = useNarrow();
  const slides = useMotionLevel() === "full";

  const { onPointerDown } = useDragResize({
    axis: "x",
    direction: -1,
    min: TOOLS_WIDTH_MIN,
    max: maxWidth,
    getValue: () => uiStore.get().toolsWidth,
    onChange: (px) => uiStore.set({ toolsWidth: px }),
    onEnd: (px) => writeDevice(TOOLS_WIDTH_KEY, String(px)),
  });

  const slide = useLayoutSlide();
  const away = !slides ? { opacity: 0 } : narrow ? { y: "100%" } : { width: 0, opacity: 0 };
  const here = !slides ? { opacity: 1 } : narrow ? { y: 0 } : { width: "auto", opacity: 1 };

  return (
    <AnimatePresence initial={false}>
      {shown ? (
        <motion.div
          key="tool-sidebar"
          initial={away}
          animate={here}
          exit={{ ...away, transition: quick }}
          transition={move}
          // Over the workspace nothing is resized, so nothing waits for it.
          onAnimationStart={drawer ? undefined : slide.start}
          onAnimationComplete={slide.end}
          className={cn("flex h-full shrink-0 overflow-hidden", drawer && "absolute inset-y-0 right-0 z-40 max-w-[calc(100%-2.5rem)] shadow-dialog",
            "narrow:left-0 narrow:top-[calc(-1*var(--titlebar-height))] narrow:h-auto narrow:max-w-none")}
        >
          <div className="relative flex h-full shrink-0 narrow:w-full">
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize tools panel"
              className={cn(
                "z-20 w-1 shrink-0 cursor-col-resize touch-none self-stretch bg-transparent transition-colors titlebar-no-drag",
                "hover:bg-foreground/15 active:bg-primary/40 narrow:hidden"
              )}
              onPointerDown={onPointerDown}
            />
            <aside
              className="flex h-full min-w-0 shrink-0 flex-col overflow-hidden border-l border-border/60 narrow:flex-1 narrow:border-l-0 bg-sidebar text-sidebar-foreground titlebar-no-drag"
              style={narrow ? undefined : { width }}
              data-region="right-sidebar"
              data-tool-panel={view}
              aria-label="Tools"
            >
              <ToolPanelTabs />
              <ExtensionSidebarBlocks side="right" placement="top" />
              <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                <ToolPanelHost />
              </div>
              <ExtensionSidebarBlocks side="right" placement="bottom" />
            </aside>
          </div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
