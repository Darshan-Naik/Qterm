import { useCallback, useRef, useState } from "react";
import { uiStore, useUI } from "@/store/ui";
import { BrowserPanel } from "./BrowserPanel";

const STORAGE_KEY = "qterm.browserSurfaceWidth";
const DEFAULT_WIDTH = 420;
const MIN_WIDTH = 300;
const MAX_WIDTH = 720;

function readWidth(): number {
  try {
    const raw = Number(localStorage.getItem(STORAGE_KEY));
    if (Number.isFinite(raw) && raw >= MIN_WIDTH && raw <= MAX_WIDTH) return raw;
  } catch {
    /* ignore */
  }
  return DEFAULT_WIDTH;
}

/** Docked browser column: own surface with URL / tabs / Go / reload inside. */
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
      try {
        localStorage.setItem(STORAGE_KEY, String(latestW));
      } catch {
        /* ignore */
      }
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
      className="relative flex h-full shrink-0 flex-col overflow-hidden border-l border-border/60"
      style={{ width: `min(${width}px, 50vw)` }}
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
