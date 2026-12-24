import { useCallback, useRef, useState } from "react";
import { readDeviceNumber, writeDevice } from "@/lib/deviceStore";
import { uiStore, useUI } from "@/store/ui";
import { BrowserPanel } from "./BrowserPanel";

const STORAGE_KEY = "qterm.browserSurfaceWidth";
const DEFAULT_WIDTH = 520;
const MIN_WIDTH = 300;
const MAX_WIDTH = 1400;

function readWidth(): number {
  return readDeviceNumber(STORAGE_KEY, DEFAULT_WIDTH, MIN_WIDTH, MAX_WIDTH);
}

/** Docked browser column: tabs, toolbar and the live page. */
export function BrowserSurface() {
  const browserPanel = useUI((s) => s.browserPanel);
  const [width, setWidth] = useState<number>(readWidth);
  const widthRef = useRef(width);
  widthRef.current = width;

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const zoom = (uiStore.get().uiZoom || 100) / 100;
    const startX = e.clientX / zoom;
    const startW = widthRef.current;
    let frame = 0;
    let latestW = startW;

    document.documentElement.classList.add("drag-resize");

    const onMove = (ev: PointerEvent) => {
      const dx = startX - ev.clientX / zoom;
      latestW = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(startW + dx)));
      if (!frame) {
        frame = requestAnimationFrame(() => {
          frame = 0;
          setWidth(latestW);
        });
      }
    };

    const onUp = () => {
      if (frame) cancelAnimationFrame(frame);
      document.documentElement.classList.remove("drag-resize");
      setWidth(latestW);
      writeDevice(STORAGE_KEY, String(latestW));
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }, []);

  if (!browserPanel) return null;

  return (
    <div
      className="relative flex h-full shrink-0 flex-col overflow-hidden border-l border-border"
      style={{ width: `min(${width}px, 70vw)` }}
      data-browser-surface=""
      aria-label="Browser"
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize browser panel"
        onPointerDown={onPointerDown}
        className="absolute inset-y-0 left-0 z-10 w-1.5 -translate-x-1/2 cursor-col-resize hover:bg-primary/30 active:bg-primary/50"
      />
      <BrowserPanel embedded />
    </div>
  );
}
