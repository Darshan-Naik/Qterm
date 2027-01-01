import { useSyncExternalStore } from "react";
import { openSettings } from "@/store/ui";

/** The machine whose own page Settings, Machines is on; "" for the list of them. */
let shown = "";
const listeners = new Set<() => void>();

export function showMachine(id: string): void {
  if (id === shown) return;
  shown = id;
  for (const listener of listeners) listener();
}

/** Opens a machine's page, wherever that is asked for. */
export function openMachineSettings(id: string): void {
  showMachine(id);
  openSettings("machines");
}

export function useShownMachine(): string {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => shown
  );
}
