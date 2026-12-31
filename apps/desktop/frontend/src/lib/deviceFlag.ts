import { useSyncExternalStore } from "react";
import { readDeviceFlag, writeDevice } from "./deviceStore";

/** An on/off choice kept on this device. Everything showing it follows a change made anywhere. */
export function createDeviceFlag(key: string, fallback: boolean) {
  let on = readDeviceFlag(key, fallback);
  const listeners = new Set<() => void>();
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
    for (const fn of listeners) fn();
  };
  return {
    get,
    set,
    subscribe,
    toggle: () => set(!on),
    useValue: (): boolean => useSyncExternalStore(subscribe, get, get),
  };
}
