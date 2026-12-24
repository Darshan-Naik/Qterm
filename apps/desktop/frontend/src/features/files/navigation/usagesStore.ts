import { useSyncExternalStore } from "react";
import type { Usage } from "./usages";

// What the usages panel shows. Kept outside React so the editor's commands
// and the file tree can open it.

export type UsagesPanelState = {
  open: boolean;
  mode: "usages" | "definitions";
  title: string;
  items: Usage[];
  loading: boolean;
};

let state: UsagesPanelState = { open: false, mode: "usages", title: "", items: [], loading: false };
// Bumped by each search and each close, so an answer that comes in after
// the panel moved on is dropped.
let search = 0;
const listeners = new Set<() => void>();

function set(next: Partial<UsagesPanelState>) {
  state = { ...state, ...next };
  for (const cb of listeners) cb();
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function showUsages(mode: UsagesPanelState["mode"], title: string, items: Usage[]) {
  search++;
  set({ open: true, mode, title, items, loading: false });
}

/** Opens the panel on a search still running. The returned function fills it in, or reports it was closed. */
export function startUsages(title: string): (items: Usage[]) => boolean {
  const ticket = ++search;
  set({ open: true, mode: "usages", title, items: [], loading: true });
  return (items) => {
    if (ticket !== search) return false;
    if (items.length > 0) set({ items, loading: false });
    else closeUsages();
    return true;
  };
}

export function closeUsages() {
  search++;
  set({ open: false, loading: false });
}

export const useUsagesPanel = (): UsagesPanelState => useSyncExternalStore(subscribe, () => state);
export const useUsagesPanelOpen = (): boolean => useSyncExternalStore(subscribe, () => state.open);
