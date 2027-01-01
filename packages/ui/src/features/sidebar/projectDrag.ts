import { useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
import { toast } from "sonner";
import { MoveProjectToGroup, ReorderProjects } from "../../../wailsjs/go/main/App";
import { beginDragResize, endDragResize } from "@/lib/dragResize";
import { dropPathsInTerminal } from "@/features/terminal/dropPaths";
import { uiStore } from "@/store/ui";
import { viewportRect } from "@/lib/viewportRect";
import { dropPlace, moveId, type DropPlace } from "./projectOrder";

/**
 * Drag to reorder projects in the rail, or onto a terminal to type the
 * project's path there. Pointer events rather than HTML5
 * drag and drop (the webview can drop `drop` events), hit-tested at most once
 * a frame, and saved once on release.
 */
const START_PX = 6;

type DragState = {
  dragId: string;
  overId: string | null;
  place: DropPlace;
  /** The terminal under the pointer. */
  terminalId: string | null;
};

/** A terminal that takes typing carries its session's id in this. */
export const TERMINAL_DROP_ATTR = "data-terminal-drop";

let state: DragState | null = null;
let suppressClick = false;
let pointer = { x: 0, y: 0 };
const movers = new Set<(x: number, y: number) => void>();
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

const terminalAt = (x: number, y: number) =>
  document.elementFromPoint(x, y)?.closest(`[${TERMINAL_DROP_ATTR}]`)?.getAttribute(TERMINAL_DROP_ATTR) || null;

function hitTest(x: number, y: number): { id: string; place: DropPlace } | null {
  const row = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>(
    "[data-project-row]"
  );
  const id = row?.dataset.projectRow;
  if (!row || !id) return null;
  const rect = viewportRect(row);
  return { id, place: dropPlace(y, rect.top, rect.height) };
}

/** A project is a folder on one computer: it can't be put among another's. */
function onSameComputer(a: string, b: string): boolean {
  const { projects } = uiStore.get();
  const machineOf = (id: string) => projects.find((p) => p.id === id)?.machine;
  return machineOf(a) === machineOf(b);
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

  const update = () => {
    frame = 0;
    if (!state) return;
    for (const move of movers) move(pointer.x, pointer.y);
    const hit = hitTest(pointer.x, pointer.y);
    const overId = hit && hit.id !== state.dragId && onSameComputer(hit.id, state.dragId) ? hit.id : null;
    const place = hit?.place ?? state.place;
    const terminalId = hit ? null : terminalAt(pointer.x, pointer.y);
    if (overId === state.overId && place === state.place && terminalId === state.terminalId) return;
    state = { ...state, overId, place, terminalId };
    emit();
  };

  const onMove = (ev: PointerEvent) => {
    pointer = { x: ev.clientX, y: ev.clientY };
    if (!state) {
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < START_PX) return;
      state = { dragId: projectId, overId: null, place: "before", terminalId: null };
      beginDragResize("grabbing");
      emit();
    }
    if (!frame) frame = requestAnimationFrame(update);
  };

  const finish = () => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
    window.removeEventListener("keydown", onKeyDown, { capture: true });
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  };

  const onUp = () => {
    // The last move may still be waiting for its frame.
    if (frame) update();
    finish();
    const done = state;
    if (!done) return;
    state = null;
    endDragResize();
    emit();
    swallowClick();
    if (done.overId) void commit(done.dragId, done.overId, done.place);
    else if (done.terminalId) {
      const path = uiStore.get().projects.find((p) => p.id === done.dragId)?.path;
      if (path) dropPathsInTerminal(done.terminalId, [path]);
    }
  };

  // The release also clicks whatever is under it; that click isn't a choice.
  const swallowClick = () => {
    suppressClick = true;
    window.setTimeout(() => {
      suppressClick = false;
    }, 0);
  };

  const onKeyDown = (ev: KeyboardEvent) => {
    if (ev.key !== "Escape" || !state) return;
    ev.preventDefault();
    ev.stopPropagation();
    onCancel();
    // The button is still down: its release ends nothing now, and clicks nothing.
    window.addEventListener("pointerup", swallowClick, { once: true });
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
  window.addEventListener("keydown", onKeyDown, { capture: true });
}

/** Follows the pointer without going through React. Called once at the start. */
export function followProjectDrag(move: (x: number, y: number) => void): () => void {
  move(pointer.x, pointer.y);
  movers.add(move);
  return () => {
    movers.delete(move);
  };
}

/** The project being dragged, or null. */
export function useDraggedProject(): string | null {
  return useSyncExternalStore(subscribe, () => state?.dragId ?? null);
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

/** Whether letting go now types the dragged project's path in this terminal. */
export function useProjectDropsHere(sessionId: string): boolean {
  return useSyncExternalStore(subscribe, () => state?.terminalId === sessionId);
}

/** Whether this row is the one being dragged. */
export function useProjectDragging(projectId: string): boolean {
  return useSyncExternalStore(subscribe, () => state?.dragId === projectId);
}
