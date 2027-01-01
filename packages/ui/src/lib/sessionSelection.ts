import type { MouseEvent } from "react";
import { NO_SELECTION, pruned, ranged, toggled, type SelectionScope } from "@/lib/selectionRules";
import { uiStore, type SessionInfo } from "@/store/ui";

// Which sidebar rows are selected, to act on several at once. What is drawn is
// read from the rows themselves (data-session-row, data-archived-row): one that
// someone else runs says so (data-managed) and is never selected.

const ROW: Record<SelectionScope, string> = {
  live: "[data-session-row]:not([data-managed])",
  archived: "[data-archived-row]",
};

function drawnRows(scope: SelectionScope): string[] {
  const rows = document.querySelectorAll<HTMLElement>(`[data-sidebar-root] ${ROW[scope]}`);
  return [...rows].map((row) => (scope === "live" ? row.dataset.sessionRow : row.dataset.archivedRow) ?? "");
}

export function clearSelection() {
  const { ids, anchor } = uiStore.get().selection;
  if (ids.length > 0 || anchor) uiStore.set({ selection: NO_SELECTION });
}

/** A plain click starts the next shift-click's range, and selects nothing. */
export function startSelectionAt(scope: SelectionScope, id: string) {
  uiStore.set({ selection: { scope, ids: [], anchor: id } });
}

/** ⌘-click and shift-click on a row. True when the click was one, and is dealt with. */
export function selectOnClick(e: MouseEvent, scope: SelectionScope, id: string): boolean {
  const { selection } = uiStore.get();
  if (e.metaKey || e.ctrlKey) uiStore.set({ selection: toggled(selection, scope, id) });
  else if (e.shiftKey) uiStore.set({ selection: ranged(selection, scope, drawnRows(scope), id) });
  else return false;
  return true;
}

/** Shift with an arrow: from one row to the next. */
export function selectBetween(from: string | undefined, to: string) {
  const { selection } = uiStore.get();
  uiStore.set({ selection: ranged(selection, "live", drawnRows("live"), to, selection.anchor ?? from ?? null) });
}

/** Drops the rows no longer drawn from the selection. */
export function pruneSelection() {
  const { selection } = uiStore.get();
  if (selection.ids.length === 0) return;
  const next = pruned(selection, new Set(drawnRows(selection.scope)));
  if (next !== selection) uiStore.set({ selection: next });
}

/** The sessions selected now: what every count says and every action takes. */
export function selectedSessions(s = uiStore.get()): SessionInfo[] {
  const { scope, ids } = s.selection;
  if (ids.length === 0) return [];
  const chosen = new Set(ids);
  return (scope === "live" ? s.sessions : s.archivedSessions).filter((session) => chosen.has(session.id));
}

/** How many of the selected rows are still in the store (primitive, safe for selectors). */
export function selectedSessionCount(s = uiStore.get()): number {
  const { scope, ids } = s.selection;
  if (ids.length === 0) return 0;
  const chosen = new Set(ids);
  let count = 0;
  for (const session of scope === "live" ? s.sessions : s.archivedSessions) {
    if (chosen.has(session.id)) count++;
  }
  return count;
}
