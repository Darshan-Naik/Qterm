import { useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
import { beginDragResize, endDragResize } from "@/lib/dragResize";
import { viewportRect } from "@/lib/viewportRect";
import { barItemAfter, type BarArea } from "./barLayout";

/**
 * Drag a bar item to another place in either bar. Pointer events rather than
 * HTML5 drag and drop (the webview can drop `drop` events), hit-tested at most
 * once a frame.
 */
const START_PX = 5;
/** How far off a bar a drop still counts as on it. */
const DROP_SLACK = 16;

/** Where a dragged item would land: ahead of `beforeId`, or at the area's end. */
export type BarDropTarget = { area: BarArea; beforeId: string | null };

type BarDrag = { id: string; target: BarDropTarget | null };

let drag: BarDrag | null = null;
let pointer = { x: 0, y: 0 };
const listeners = new Set<() => void>();
const movers = new Set<(x: number, y: number) => void>();

function setDrag(next: BarDrag | null) {
  drag = next;
  for (const fn of listeners) fn();
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function rectOf(selector: string): { el: HTMLElement; rect: DOMRect } | null {
  const el = document.querySelector<HTMLElement>(selector);
  return el ? { el, rect: viewportRect(el) } : null;
}

// Read from where things are on screen: an area with nothing in it has no
// width of its own to be over.
function dropTargetAt(x: number, y: number): BarDropTarget | null {
  const top = rectOf('[data-region="titlebar"]')?.rect;
  const bottom = rectOf('[data-region="bottombar"]')?.rect;
  const bar =
    top && y <= top.bottom + DROP_SLACK ? "top" : bottom && y >= bottom.top - DROP_SLACK ? "bottom" : null;
  if (!bar) return null;
  const left = rectOf(`[data-bar-area="${bar}-left"]`);
  const right = rectOf(`[data-bar-area="${bar}-right"]`);
  if (!left || !right) return null;
  const onLeft = x < (left.rect.right + right.rect.left) / 2;
  const items = [...(onLeft ? left : right).el.querySelectorAll<HTMLElement>("[data-bar-item]")].map((el) => {
    const rect = viewportRect(el);
    return { id: el.dataset.barItem ?? "", left: rect.left, width: rect.width };
  });
  return { area: `${bar}-${onLeft ? "left" : "right"}`, beforeId: barItemAfter(x, items) };
}

const sameTarget = (a: BarDropTarget | null, b: BarDropTarget | null) =>
  a?.area === b?.area && a?.beforeId === b?.beforeId;

/** The release also clicks the item under it when it lands where it was. */
function swallowClick() {
  const swallow = (e: MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener("click", swallow, { capture: true, once: true });
  window.setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
}

/** Pointer-down on an item: becomes a drag once the pointer travels a few px. */
export function startBarDrag(
  e: ReactPointerEvent<HTMLElement>,
  id: string,
  onDrop: (target: BarDropTarget) => void
) {
  if (e.button !== 0 || e.ctrlKey) return;
  const start = { x: e.clientX, y: e.clientY };
  let frame = 0;

  const update = () => {
    frame = 0;
    if (!drag) return;
    for (const move of movers) move(pointer.x, pointer.y);
    const target = dropTargetAt(pointer.x, pointer.y);
    if (!sameTarget(target, drag.target)) setDrag({ ...drag, target });
  };

  const onMove = (ev: PointerEvent) => {
    pointer = { x: ev.clientX, y: ev.clientY };
    if (!drag) {
      if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < START_PX) return;
      beginDragResize("grabbing");
      setDrag({ id, target: null });
    }
    if (!frame) frame = requestAnimationFrame(update);
  };

  const finish = () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("keydown", onKeyDown, { capture: true });
    if (frame) cancelAnimationFrame(frame);
    if (!drag) return false;
    endDragResize();
    setDrag(null);
    return true;
  };

  const cancel = () => void finish();

  const onUp = (ev: PointerEvent) => {
    if (!drag) return cancel();
    const target = dropTargetAt(ev.clientX, ev.clientY);
    finish();
    swallowClick();
    if (target) onDrop(target);
  };

  const onKeyDown = (ev: KeyboardEvent) => {
    if (ev.key !== "Escape" || !drag) return;
    ev.preventDefault();
    ev.stopPropagation();
    finish();
    swallowClick();
  };

  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("keydown", onKeyDown, { capture: true });
}

/** The item being dragged, or null. */
export function useDraggedBarItem(): string | null {
  return useSyncExternalStore(subscribe, () => drag?.id ?? null);
}

/** Where the dragged item would land in this area, or null. */
export function useBarDropTarget(area: BarArea): BarDropTarget | null {
  return useSyncExternalStore(subscribe, () => (drag?.target?.area === area ? drag.target : null));
}

/** Follows the pointer without going through React. Called once at the start. */
export function followBarDrag(move: (x: number, y: number) => void): () => void {
  move(pointer.x, pointer.y);
  movers.add(move);
  return () => {
    movers.delete(move);
  };
}
