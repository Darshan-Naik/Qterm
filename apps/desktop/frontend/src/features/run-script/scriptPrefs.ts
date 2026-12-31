import { useSyncExternalStore } from "react";
import { readDeviceJSON, writeDeviceJSON } from "@/lib/deviceStore";
import { recentNames, type LastRuns } from "./scripts";

// Per-device conveniences, per project directory: pinned scripts, when each
// was last run, and which terminal ran it.

type ByDir<T> = Record<string, T>;

function createStore<T>(key: string, empty: T) {
  let all = readDeviceJSON<ByDir<T>>(key, {});
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  };
  const get = (dir: string): T => all[dir] ?? empty;
  return {
    get,
    update(dir: string, fn: (cur: T) => T) {
      all = { ...all, [dir]: fn(get(dir)) };
      writeDeviceJSON(key, all);
      for (const l of listeners) l();
    },
    use: (dir: string): T => useSyncExternalStore(subscribe, () => get(dir), () => get(dir)),
    useSome: (test: (value: T) => boolean): boolean => {
      const read = () => Object.values(all).some(test);
      return useSyncExternalStore(subscribe, read, read);
    },
  };
}

const pins = createStore<string[]>("qterm.runScript.pins", []);
const terminals = createStore<Record<string, string>>("qterm.runScript.terminals", {});
const lastRuns = createStore<LastRuns>("qterm.runScript.lastRuns", {});

export const usePinnedScripts = pins.use;
export const useScriptTerminals = terminals.use;
export const useLastRuns = lastRuns.use;

/** Whether a terminal was opened to run a script. */
export const useIsScriptTerminal = (id: string): boolean => terminals.useSome((byName) => Object.values(byName).includes(id));

export function toggleScriptPin(dir: string, name: string) {
  pins.update(dir, (cur) => (cur.includes(name) ? cur.filter((n) => n !== name) : [...cur, name]));
}

/** Kept to the ones that can still show as recent. */
export function rememberScriptRun(dir: string, name: string) {
  lastRuns.update(dir, (cur) => {
    const next = { ...cur, [name]: Date.now() };
    return Object.fromEntries(recentNames(next).map((n) => [n, next[n]]));
  });
}

export function scriptTerminal(dir: string, key: string): string | undefined {
  return terminals.get(dir)[key];
}

export function rememberScriptTerminal(dir: string, key: string, sessionId: string) {
  terminals.update(dir, (cur) => ({ ...cur, [key]: sessionId }));
}
