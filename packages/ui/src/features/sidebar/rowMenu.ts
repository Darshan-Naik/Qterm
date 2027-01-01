import { useSyncExternalStore, type MouseEvent } from "react";
import { clearSelection } from "@/lib/sessionSelection";
import { uiStore } from "@/store/ui";

// One menu for all the rows of a kind, opened for the row that was clicked, rather
// than one mounted on every row. The row passes its id; the menu reads the rest
// live, so it is right about a session renamed or pinned while it is open.

export type RowKind = "session" | "archived" | "project";

export type RowMenu = { kind: RowKind; id: string; x: number; y: number };

let open: RowMenu | null = null;
const listeners = new Set<() => void>();

function set(next: RowMenu | null) {
  if (open === next) return;
  open = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function openRowMenu(e: MouseEvent<HTMLElement>, kind: RowKind, id: string) {
  e.preventDefault();
  e.stopPropagation();
  const { selection } = uiStore.get();
  // On a row outside the selection the menu is about that row alone.
  if (!selection.ids.includes(id)) clearSelection();
  // From the keyboard there is no pointer: it opens at the row.
  const rect = e.clientX || e.clientY ? null : e.currentTarget.getBoundingClientRect();
  set({ kind, id, x: rect ? rect.left + 24 : e.clientX, y: rect ? rect.bottom : e.clientY });
}

export const closeRowMenu = () => set(null);

/** The menu open on a row of this kind. */
export function useRowMenu(kind: RowKind): RowMenu | null {
  return useSyncExternalStore(subscribe, () => (open?.kind === kind ? open : null));
}

/** Whether the menu is this row's, which keeps its hover look for as long. */
export function useRowMenuOpen(kind: RowKind, id: string): boolean {
  return useSyncExternalStore(subscribe, () => open?.kind === kind && open.id === id);
}
