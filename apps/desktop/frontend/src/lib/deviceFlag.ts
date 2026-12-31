import { useSyncExternalStore } from "react";
import { readDeviceFlag, writeDevice } from "./deviceStore.ts";

function parseFlag(raw: string | null, fallback: boolean): boolean {
  if (raw === "true" || raw === "1") return true;
  if (raw === "false" || raw === "0") return false;
  return fallback;
}

/** An on/off choice kept on this device. Everything showing it follows a change made anywhere. */
export function createDeviceFlag(key: string, fallback: boolean) {
  let on = readDeviceFlag(key, fallback);
  const listeners = new Set<() => void>();
  const emit = () => {
    for (const fn of listeners) fn();
  };
  const get = () => on;
  const subscribe = (fn: () => void) => {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  };
  const set = (next: boolean) => {
    if (next === on) return;
    on = next;
    writeDevice(key, String(next));
    emit();
  };
  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("storage", (e: StorageEvent) => {
      if (e.key !== key) return;
      const next = parseFlag(e.newValue, fallback);
      if (next === on) return;
      on = next;
      emit();
    });
  }
  return {
    get,
    set,
    subscribe,
    toggle: () => set(!on),
    useValue: (): boolean => useSyncExternalStore(subscribe, get, get),
  };
}
