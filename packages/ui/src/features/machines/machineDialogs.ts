import { useSyncExternalStore } from "react";

/** Which of the machines' dialogs is open. They can be asked for from the sidebar, a menu or Settings. */
export type MachineDialog = { kind: "add" } | { kind: "folder"; machineId: string; onAdded?: (projectId: string) => void };

let open: MachineDialog | null = null;
const listeners = new Set<() => void>();

function show(next: MachineDialog | null) {
  open = next;
  for (const listener of listeners) listener();
}

export const openAddMachine = () => show({ kind: "add" });
/** Pick a folder on a machine to add as a project. */
export const openMachineFolder = (machineId: string, onAdded?: (projectId: string) => void) =>
  show({ kind: "folder", machineId, onAdded });
/** The same, on the computer the engine is on. */
export const openComputerFolder = () => show({ kind: "folder", machineId: "" });
export const closeMachineDialog = () => show(null);

export function useMachineDialog(): MachineDialog | null {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => open
  );
}
