import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useDragResize } from "@/hooks/useDragResize";
import { useLayoutSlide } from "@/hooks/useLayoutSlide";
import { readDeviceNumber, writeDevice } from "@/lib/deviceStore";
import { MOTION_EASE } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { ExtensionSidebarBlocks } from "@/features/extensions";
import { ToolPanelHost } from "./ToolPanelHost";
import { ToolPanelTabs } from "./ToolPanelTabs";
import { TOOL_PANEL_DEFAULT_PX } from "./sidebarLayout";
import { isToolsSidebarOpen } from "./toolsViewMemory";

const STORAGE_KEY = "qterm.toolsPanelWidth";
const MIN_WIDTH = 200;
const MAX_WIDTH = 560;

function readSavedWidth(): number {
  return readDeviceNumber(STORAGE_KEY, TOOL_PANEL_DEFAULT_PX, MIN_WIDTH, MAX_WIDTH);
}

function maxWidth(): number {
  const cap = typeof window !== "undefined" ? Math.min(MAX_WIDTH, Math.floor(window.innerWidth * 0.55)) : MAX_WIDTH;
  return Math.max(MIN_WIDTH, cap);
}

/** Single right tools panel (files / git / session / extensions), resizable and closed by default. */
export function ToolSidebar() {
  const view = useUI((s) => s.sidebarView);
  const [width, setWidth] = useState<number>(readSavedWidth);

  const { onPointerDown } = useDragResize({
    axis: "x",
    direction: -1,
    min: MIN_WIDTH,
    max: maxWidth,
    getValue: () => width,
    onChange: setWidth,
    onEnd: (px) => writeDevice(STORAGE_KEY, String(px)),
  });

  const panelOpen = isToolsSidebarOpen(view);
  const slide = useLayoutSlide();

  return (
    <AnimatePresence initial={false}>
      {panelOpen ? (
        <motion.div
          key="tool-sidebar"
          initial={{ width: 0, opacity: 0 }}
          animate={{ width: "auto", opacity: 1 }}
          exit={{ width: 0, opacity: 0 }}
          transition={{ duration: 0.2, ease: MOTION_EASE }}
          onAnimationStart={slide.start}
          onAnimationComplete={slide.end}
          className="flex h-full shrink-0 overflow-hidden"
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
