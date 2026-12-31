import { AnimatePresence, motion } from "motion/react";
import { useDragResize } from "@/hooks/useDragResize";
import { useLayoutSlide } from "@/hooks/useLayoutSlide";
import { writeDevice } from "@/lib/deviceStore";
import { MOTION_DURATION_FAST, MOTION_DURATION_NORMAL, MOTION_EASE, useMotionLevel } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { TOOLS_WIDTH_KEY, TOOLS_WIDTH_MAX, TOOLS_WIDTH_MIN } from "@/store/defaults";
import { uiStore, useUI } from "@/store/ui";
import { ExtensionSidebarBlocks } from "@/features/extensions";
import { ToolPanelHost } from "./ToolPanelHost";
import { ToolPanelTabs } from "./ToolPanelTabs";

function maxWidth(): number {
  return Math.max(TOOLS_WIDTH_MIN, Math.min(TOOLS_WIDTH_MAX, Math.floor(window.innerWidth * 0.55)));
}

/** Single right tools panel (files / git / session / extensions), resizable and closed by default. */
export function ToolSidebar() {
  const view = useUI((s) => s.sidebarView);
  const width = useUI((s) => s.toolsWidth);
  const shown = useUI((s) => s.sidebars.right !== "hidden");
  const drawer = useUI((s) => s.sidebars.rightFloats);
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
  const away = slides ? { width: 0, opacity: 0 } : { opacity: 0 };

  return (
    <AnimatePresence initial={false}>
      {shown ? (
        <motion.div
          key="tool-sidebar"
          initial={away}
          animate={slides ? { width: "auto", opacity: 1 } : { opacity: 1 }}
          exit={{ ...away, transition: { duration: MOTION_DURATION_FAST, ease: MOTION_EASE } }}
          transition={{ duration: MOTION_DURATION_NORMAL, ease: MOTION_EASE }}
          // Over the workspace nothing is resized, so nothing waits for it.
          onAnimationStart={drawer ? undefined : slide.start}
          onAnimationComplete={slide.end}
          className={cn("flex h-full shrink-0 overflow-hidden", drawer && "absolute inset-y-0 right-0 z-40 max-w-[calc(100%-2.5rem)] shadow-dialog")}
        >
          <div className="relative flex h-full shrink-0">
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize tools panel"
              className={cn(
                "z-20 w-1 shrink-0 cursor-col-resize touch-none self-stretch bg-transparent transition-colors titlebar-no-drag",
                "hover:bg-foreground/15 active:bg-primary/40"
              )}
              onPointerDown={onPointerDown}
            />
            <aside
              className="flex h-full min-w-0 shrink-0 flex-col overflow-hidden border-l border-border/60 bg-sidebar text-sidebar-foreground titlebar-no-drag"
              style={{ width }}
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
