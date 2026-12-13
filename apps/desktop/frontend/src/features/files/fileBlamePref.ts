import { useSyncExternalStore } from "react";

const BLAME_PREF_KEY = "qterm:line-blame";
const listeners = new Set<() => void>();

function readPref(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(BLAME_PREF_KEY) === "1";
  } catch {
    return false;
  }
}

let enabled = readPref();

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

function getSnapshot(): boolean {
  return enabled;
}

export function useLineBlameEnabled(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function setLineBlameEnabled(next: boolean): void {
  if (next === enabled) return;
  enabled = next;
  try {
    localStorage.setItem(BLAME_PREF_KEY, next ? "1" : "0");
  } catch {
    /* ignore */
  }
  for (const cb of listeners) cb();
}

export function toggleLineBlame(): void {
  setLineBlameEnabled(!enabled);
}
