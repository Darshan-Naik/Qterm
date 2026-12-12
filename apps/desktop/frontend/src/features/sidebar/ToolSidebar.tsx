import { useCallback, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { beginDragResize, endDragResize } from "@/lib/dragResize";
import { MOTION_EASE } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { uiStore, useUI } from "@/store/ui";
import { ExtensionSidebarBlocks } from "@/features/extensions";
import { ToolPanelHost } from "./ToolPanelHost";
import { ToolPanelTabs } from "./ToolPanelTabs";
import { TOOL_PANEL_DEFAULT_PX } from "./sidebarLayout";
import { isToolsSidebarOpen } from "./toolsViewMemory";

const STORAGE_KEY = "qterm.toolsPanelWidth";
const MIN_WIDTH = 200;
const MAX_WIDTH = 560;

function readSavedWidth(): number {
  try {
    const raw = Number(window.localStorage.getItem(STORAGE_KEY));
    if (Number.isFinite(raw) && raw >= MIN_WIDTH && raw <= MAX_WIDTH) return raw;
  } catch {
    /* ignore */
  }
  return TOOL_PANEL_DEFAULT_PX;
}

function clampWidth(px: number): number {
  const cap = typeof window !== "undefined" ? Math.min(MAX_WIDTH, Math.floor(window.innerWidth * 0.55)) : MAX_WIDTH;
  return Math.max(MIN_WIDTH, Math.min(Math.max(MIN_WIDTH, cap), Math.round(px)));
}

/** Single right tools panel (files / git / session / extensions), resizable and closed by default. */
export function ToolSidebar() {
  const view = useUI((s) => s.sidebarView);
  const [width, setWidth] = useState<number>(readSavedWidth);
  const dragging = useRef(false);
  const pending = useRef(width);
  const raf = useRef(0);

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    beginDragResize("col-resize");
  }, []);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging.current) return;
    e.preventDefault();
    const zoom = (uiStore.get().uiZoom || 100) / 100;
    const viewportW = window.innerWidth / zoom;
    pending.current = clampWidth(viewportW - e.clientX / zoom);
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      setWidth(pending.current);
    });
  }, []);

  const endDrag = useCallback(() => {
    if (!dragging.current) return;
    dragging.current = false;
    if (raf.current) {
      cancelAnimationFrame(raf.current);
      raf.current = 0;
      setWidth(pending.current);
    }
    endDragResize();
    try {
      window.localStorage.setItem(STORAGE_KEY, String(pending.current));
    } catch {
      /* ignore */
    }
  }, []);

  const panelOpen = isToolsSidebarOpen(view);

  return (
    <AnimatePresence initial={false}>
      {panelOpen ? (
        <motion.div
          key="tool-sidebar"
          initial={{ width: 0, opacity: 0 }}
          animate={{ width: "auto", opacity: 1 }}
          exit={{ width: 0, opacity: 0 }}
          transition={{ duration: 0.2, ease: MOTION_EASE }}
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
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
            />
            <aside
              className="flex h-full min-w-0 shrink-0 flex-col overflow-hidden border-l border-border/60 bg-sidebar text-sidebar-foreground titlebar-no-drag"
              style={{ width }}
              data-tool-panel={view}
              aria-label="Tools"
            >
              <ToolPanelTabs compact={width < 220} panelWidth={width} />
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
