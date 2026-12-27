import { lazy, Suspense, useRef, useState } from "react";
import { useDragResize } from "@/hooks/useDragResize";
import { readDeviceNumber, writeDevice } from "@/lib/deviceStore";
import { useUI } from "@/store/ui";

const BrowserPanel = lazy(() =>
  import("./BrowserPanel").then((m) => ({ default: m.BrowserPanel }))
);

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

  const { onPointerDown } = useDragResize({
    axis: "x",
    direction: -1,
    min: MIN_WIDTH,
    max: MAX_WIDTH,
    getValue: () => widthRef.current,
    onChange: setWidth,
    onEnd: (finalW) => writeDevice(STORAGE_KEY, String(finalW)),
  });

  if (!browserPanel) return null;

  return (
    <div
      className="relative flex h-full shrink-0 flex-col overflow-hidden border-l border-border bg-panel"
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
      <Suspense fallback={null}>
        <BrowserPanel embedded />
      </Suspense>
    </div>
  );
}
