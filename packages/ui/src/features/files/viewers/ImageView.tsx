import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { ImageOff } from "lucide-react";
import { animate } from "motion/react";
import { EmptyState } from "@/components/ui/empty-state";
import { quick } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { clampScale, fitScale, PADDING, scrollFor, toggledScale, type Point, type Size } from "./zoom";
import { ZoomControls } from "./ZoomControls";

/** How far one press of a zoom button goes. */
const BUTTON_ZOOM = 1.25;
const WHEEL_RATE = 0.0025;
// A pinch sent as a wheel event moves far less than a wheel does.
const PINCH_RATE = 0.01;
/** For a drawing that doesn't say how big it is. */
const UNSIZED: Size = { w: 512, h: 512 };

// WebKit's own pinch events; the DOM types don't have them.
type GestureEvent = Event & { scale: number; clientX: number; clientY: number };

/**
 * A picture fitted to the pane. Pinch, ⌘-scroll, + and - or the buttons zoom,
 * scroll and drag pan, a double click goes between fitted and actual size.
 */
export function ImageView({
  url,
  name,
  bar,
}: {
  url: string;
  name: string;
  /** The end of the bar above it, for the zoom controls. */
  bar: HTMLElement | null;
}) {
  const paneRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [pane, setPane] = useState<Size>({ w: 0, h: 0 });
  /** Null follows the pane's size. */
  const [zoom, setZoom] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fit = size ? fitScale(size, pane) : 1;
  const scale = zoom ?? fit;
  const latest = useRef({ size, pane, scale });
  latest.current = { size, pane, scale };
  // Where the pane has to be scrolled to once the new scale is laid out.
  const pendingScroll = useRef<Point | null>(null);

  useEffect(() => {
    setFailed(false);
  }, [url]);

  useLayoutEffect(() => {
    const el = paneRef.current;
    if (!el) return;
    const measure = () => setPane({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [failed]);

  const zoomTo = useCallback((next: number, at?: Point) => {
    const el = paneRef.current;
    const { size, pane, scale } = latest.current;
    if (!el || !size) return;
    const to = clampScale(next);
    const rect = el.getBoundingClientRect();
    const x = at ? at.x - rect.left : pane.w / 2;
    const y = at ? at.y - rect.top : pane.h / 2;
    pendingScroll.current = {
      x: scrollFor({ image: size.w, pane: pane.w, scroll: el.scrollLeft, at: x, from: scale, to }),
      y: scrollFor({ image: size.h, pane: pane.h, scroll: el.scrollTop, at: y, from: scale, to }),
    };
    setZoom(to);
  }, []);

  // A press goes there in one short movement; a wheel or a pinch is one already.
  // `aim` is where that ends, for the next press to count from.
  const aim = useRef<{ scale: number; stop: () => void } | null>(null);
  const settle = useCallback(() => {
    aim.current?.stop();
    aim.current = null;
  }, []);
  const easeTo = useCallback(
    (next: number, at?: Point, done?: () => void) => {
      settle();
      const to = clampScale(next);
      const moving = animate(latest.current.scale, to, {
        ...quick,
        onUpdate: (scale) => zoomTo(scale, at),
        onComplete: () => {
          aim.current = null;
          done?.();
        },
      });
      aim.current = { scale: to, stop: () => moving.stop() };
    },
    [settle, zoomTo],
  );
  useEffect(() => settle, [settle]);

  useLayoutEffect(() => {
    const to = pendingScroll.current;
    if (!to) return;
    pendingScroll.current = null;
    paneRef.current?.scrollTo(to.x, to.y);
  }, [scale]);

  // Native listeners: React's wheel listener can't stop the page from
  // scrolling, and it knows nothing of WebKit's pinch.
  useEffect(() => {
    const el = paneRef.current;
    if (!el) return;
    let pinchFrom = 1;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      settle();
      const rate = e.ctrlKey ? PINCH_RATE : WHEEL_RATE;
      zoomTo(latest.current.scale * Math.exp(-e.deltaY * rate), { x: e.clientX, y: e.clientY });
    };
    const onPinchStart = (e: Event) => {
      e.preventDefault();
      settle();
      pinchFrom = latest.current.scale;
    };
    const onPinch = (e: Event) => {
      e.preventDefault();
      const g = e as GestureEvent;
      zoomTo(pinchFrom * g.scale, { x: g.clientX, y: g.clientY });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("gesturestart", onPinchStart);
    el.addEventListener("gesturechange", onPinch);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("gesturestart", onPinchStart);
      el.removeEventListener("gesturechange", onPinch);
    };
  }, [zoomTo, settle, failed]);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const el = paneRef.current;
    if (e.button !== 0 || !el || (el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)) return;
    e.preventDefault();
    const from = { x: e.clientX + el.scrollLeft, y: e.clientY + el.scrollTop };
    const move = (ev: globalThis.PointerEvent) => el.scrollTo(from.x - ev.clientX, from.y - ev.clientY);
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      setDragging(false);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
    setDragging(true);
  };

  if (failed) return <EmptyState icon={ImageOff} title="This image can’t be shown" />;

  const zoomIn = () => easeTo((aim.current?.scale ?? scale) * BUTTON_ZOOM);
  const zoomOut = () => easeTo((aim.current?.scale ?? scale) / BUTTON_ZOOM);
  const showAll = () => easeTo(fit, undefined, () => setZoom(null));
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "+" || e.key === "=") zoomIn();
    else if (e.key === "-") zoomOut();
    else if (e.key === "0") showAll();
    else return;
    e.preventDefault();
  };

  return (
    <div className="relative h-full min-h-0 w-full">
      <div
        ref={paneRef}
        data-tab-focus=""
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className={cn("h-full w-full overflow-auto outline-none", dragging ? "cursor-grabbing" : "cursor-grab")}
        onPointerDown={onPointerDown}
        onDoubleClick={(e) => easeTo(toggledScale(scale, fit), { x: e.clientX, y: e.clientY })}
      >
        <div className="flex min-h-full w-max min-w-full items-center justify-center" style={{ padding: PADDING }}>
          <img
            src={url}
            alt={name}
            draggable={false}
            onLoad={(e) => {
              const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
              setSize(w > 0 && h > 0 ? { w, h } : UNSIZED);
            }}
            onError={() => setFailed(true)}
            className={cn("max-w-none select-none rounded-sm", !size && "opacity-0")}
            style={{
              width: size ? size.w * scale : undefined,
              height: size ? size.h * scale : undefined,
              // Past double size, pixels are what is being looked at.
              imageRendering: scale > 2 ? "pixelated" : undefined,
              // A neutral check behind transparent pixels, from the theme's own greys.
              backgroundImage: "conic-gradient(var(--muted) 25%, transparent 0 50%, var(--muted) 0 75%, transparent 0)",
              backgroundSize: "16px 16px",
            }}
          />
        </div>
      </div>
      {size && bar
        ? createPortal(
            <ZoomControls
              size={`${size.w} × ${size.h}`}
              percent={Math.round(scale * 100)}
              onOut={zoomOut}
              onIn={zoomIn}
              onActual={() => easeTo(1)}
              onFit={showAll}
            />,
            bar,
          )
        : null}
    </div>
  );
}
