import { useSyncExternalStore } from "react";
import { AppUpdateState } from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import type { State } from "../../../bindings/qterm/internal/update/models";

/** The app's own updater, as main sees it (internal/update.State). */
export type AppUpdate = State;

let state: AppUpdate | null = null;
let started = false;
const listeners = new Set<() => void>();

function take(next: AppUpdate | null | undefined) {
  if (!next) return;
  state = next;
  for (const listener of listeners) listener();
}

function start() {
  if (started) return;
  started = true;
  (EventsOn as (event: string, handler: (next: AppUpdate) => void) => unknown)("app:update-changed", take);
  void AppUpdateState()
    .then((next) => {
      // An event that got here first is newer.
      if (!state) take(next);
    })
    .catch(() => undefined);
}

export function subscribeAppUpdate(listener: () => void): () => void {
  start();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const getAppUpdate = () => state;

export function useAppUpdate(): AppUpdate | null {
  return useSyncExternalStore(subscribeAppUpdate, getAppUpdate, getAppUpdate);
}
