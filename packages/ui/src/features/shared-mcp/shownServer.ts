import { useSyncExternalStore } from "react";
import { openSettings } from "@/store/ui";

/** The server whose own page is open, and on which computer; null for the lists. */
type Shown = { machineId: string; id: string } | null;

let shown: Shown = null;
/** The one that was open last: where the list is gone back to. */
let left: Shown = null;
const listeners = new Set<() => void>();

export function showSharedServer(next: Shown): void {
  if (next?.id === shown?.id && next?.machineId === shown?.machineId) return;
  left = next ? null : shown;
  shown = next;
  for (const listener of listeners) listener();
}

/** Opens the page of this computer's shared servers, wherever that is asked for. */
export function openSharedServers(): void {
  showSharedServer(null);
  openSettings("mcp");
}

/** Whether the list was just come back to from this one's page. Said once. */
export function cameBackFrom(machineId: string, id: string): boolean {
  if (left?.id !== id || left.machineId !== machineId) return false;
  left = null;
  return true;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The id of the server to show the page of on a computer; "" for its list. */
export function useShownServer(machineId: string): string {
  return useSyncExternalStore(subscribe, () => (shown?.machineId === machineId ? shown.id : ""));
}
