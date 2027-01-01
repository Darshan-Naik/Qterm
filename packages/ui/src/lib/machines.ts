import { useSyncExternalStore } from "react";
import { uiStore } from "@/store/ui";
import { ListMachines, ListProjectGroups, ListProjects } from "../../wailsjs/go/main/App";
import { EventsOn } from "../../wailsjs/runtime/runtime";
import { machineOfPath, type Machine } from "./machineNames";

/** The user's other computers, as the app stands with each. */

let machines: readonly Machine[] = [];
let bound = false;
const listeners = new Set<() => void>();

/** The sidebar lists a machine as a group, by its name there. */
async function relist() {
  const [groups, projects] = await Promise.all([ListProjectGroups(), ListProjects()]);
  uiStore.set({ projectGroups: groups ?? [], projects: (projects ?? []).slice() });
}

function apply(next: readonly Machine[] | null | undefined) {
  const before = machines;
  machines = next ?? [];
  const names = (list: readonly Machine[]) => list.map((m) => `${m.id}:${m.name}`).join("|");
  if (names(before) !== names(machines)) void relist().catch(() => undefined);
  for (const listener of listeners) listener();
}

/** Once per window, at its start: the sidebar's groups come from here too. */
export function followMachines(): void {
  if (bound) return;
  bound = true;
  let heard = false;
  EventsOn("machines:changed", (list: Machine[]) => {
    heard = true;
    apply(list);
  });
  void ListMachines()
    .then((list) => {
      if (!heard) apply(list as Machine[]);
    })
    .catch(() => undefined);
}

function subscribe(listener: () => void) {
  followMachines();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useMachines(): readonly Machine[] {
  return useSyncExternalStore(subscribe, () => machines);
}

export function useMachine(id: string | undefined): Machine | undefined {
  return useSyncExternalStore(subscribe, () => (id ? machines.find((m) => m.id === id) : undefined));
}

/**
 * The machine, while it can't be reached: nothing on it can be worked with until
 * it is back. Undefined for this computer, and for one that is connected.
 */
export function useAwayMachine(id: string | undefined): Machine | undefined {
  const machine = useMachine(id);
  return machine && machine.status !== "connected" ? machine : undefined;
}

/** The same, asked once. */
export function awayMachine(id: string): Machine | undefined {
  const machine = id ? machines.find((m) => m.id === id) : undefined;
  return machine && machine.status !== "connected" ? machine : undefined;
}

/** The sessions on a machine, by id. */
export function sessionsOnMachine(machineId: string): string[] {
  return uiStore
    .get()
    .sessions.filter((s) => machineOfPath(s.cwd) === machineId)
    .map((s) => s.id);
}
