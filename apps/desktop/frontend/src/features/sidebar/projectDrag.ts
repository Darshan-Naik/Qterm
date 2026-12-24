import { useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
import { toast } from "sonner";
import { MoveProjectToGroup, ReorderProjects } from "../../../wailsjs/go/main/App";
import { beginDragResize, endDragResize } from "@/lib/dragResize";
import { uiStore } from "@/store/ui";
import { viewportRect } from "@/lib/viewportRect";
import { dropPlace, moveId, type DropPlace } from "./projectOrder";

/**
 * Drag to reorder projects in the rail. Pointer events rather than HTML5
 * drag and drop (the webview can drop `drop` events), hit-tested at most once
 * a frame, and saved once on release.
 */
const START_PX = 6;

type DragState = { dragId: string; overId: string | null; place: DropPlace };

let state: DragState | null = null;
let suppressClick = false;
const listeners = new Set<() => void>();

function emit() {
  for (const fn of listeners) fn();
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function hitTest(x: number, y: number): { id: string; place: DropPlace } | null {
  const row = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>(
    "[data-project-row]"
  );
  const id = row?.dataset.projectRow;
  if (!row || !id) return null;
  const rect = viewportRect(row);
  return { id, place: dropPlace(y, rect.top, rect.height) };
}

async function commit(dragId: string, targetId: string, place: DropPlace) {
  const { projects } = uiStore.get();
  const dragged = projects.find((p) => p.id === dragId);
  const target = projects.find((p) => p.id === targetId);
  if (!dragged || !target) return;
  const order = moveId(
    projects.map((p) => p.id),
    dragId,
    targetId,
    place
  );
  const byId = new Map(projects.map((p) => [p.id, p]));
  // Dropping beside a project in another group moves it into that group.
  const groupId = target.groupId || undefined;
  const regroup = (dragged.groupId || undefined) !== groupId;
  uiStore.set({
    projects: order.map((id) => {
      const p = byId.get(id)!;
      return id === dragId && regroup ? { ...p, groupId } : p;
    }),
  });
  try {
    if (regroup) await MoveProjectToGroup(dragId, groupId || "");
    await ReorderProjects(order);
  } catch (e) {
    toast.error(String((e as { message?: string })?.message || e || "Could not reorder projects"));
  }
}

/** Pointer-down on a project row: becomes a drag once the pointer travels a few px. */
export function startProjectDrag(e: ReactPointerEvent, projectId: string) {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
  if ((e.target as HTMLElement).closest("[data-no-project-drag], input")) return;
  const startX = e.clientX;
  const startY = e.clientY;
  let frame = 0;
  let last = { x: startX, y: startY };

  const update = () => {
    frame = 0;
    if (!state) return;
    const hit = hitTest(last.x, last.y);
    const overId = hit && hit.id !== state.dragId ? hit.id : null;
    const place = hit?.place ?? state.place;
    if (overId === state.overId && place === state.place) return;
    state = { ...state, overId, place };
    emit();
  };

  const onMove = (ev: PointerEvent) => {
    last = { x: ev.clientX, y: ev.clientY };
    if (!state) {
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < START_PX) return;
      state = { dragId: projectId, overId: null, place: "before" };
      beginDragResize("grabbing");
      emit();
    }
    if (!frame) frame = requestAnimationFrame(update);
  };

  const finish = () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  };

  const onUp = () => {
    finish();
    const done = state;
    if (!done) return;
    state = null;
    endDragResize();
    emit();
    // The release also clicks whatever is under it; that click isn't a choice.
    suppressClick = true;
    window.setTimeout(() => {
      suppressClick = false;
    }, 0);
    if (done.overId) void commit(done.dragId, done.overId, done.place);
  };

  const onCancel = () => {
    finish();
    if (!state) return;
    state = null;
    endDragResize();
    emit();
  };

  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onCancel);
}

/** True for the click that ends a drag, so rows can ignore it. */
export function isProjectDragClick(): boolean {
  return suppressClick;
}

/** Where a drop on this row would land, or null. */
export function useProjectDropMark(projectId: string): DropPlace | null {
  return useSyncExternalStore(subscribe, () =>
    state && state.overId === projectId ? state.place : null
  );
}

/** Whether this row is the one being dragged. */
export function useProjectDragging(projectId: string): boolean {
  return useSyncExternalStore(subscribe, () => state?.dragId === projectId);
}
