import { useSyncExternalStore } from "react";

// Per-device conveniences: pinned scripts and which terminal last ran each
// script, per project directory.
const PINS_KEY = "qterm.runScript.pins";
const TERMINALS_KEY = "qterm.runScript.terminals";

type Store = Record<string, string[]>;
type TerminalStore = Record<string, Record<string, string>>;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or blocked: pins are a convenience */
  }
}

let pins: Store = read<Store>(PINS_KEY, {});
let terminals: TerminalStore = read<TerminalStore>(TERMINALS_KEY, {});
const listeners = new Set<() => void>();
const EMPTY: string[] = [];

function emit() {
  for (const l of listeners) l();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function usePinnedScripts(dir: string): string[] {
  return useSyncExternalStore(
    subscribe,
    () => pins[dir] ?? EMPTY,
    () => pins[dir] ?? EMPTY
  );
}

export function toggleScriptPin(dir: string, name: string) {
  const cur = pins[dir] ?? [];
  const next = cur.includes(name) ? cur.filter((n) => n !== name) : [...cur, name];
  pins = { ...pins, [dir]: next };
  write(PINS_KEY, pins);
  emit();
}

export function scriptTerminal(dir: string, name: string): string | undefined {
  return terminals[dir]?.[name];
}

export function useScriptTerminals(dir: string): Record<string, string> | undefined {
  return useSyncExternalStore(
    subscribe,
    () => terminals[dir],
    () => terminals[dir]
  );
}

export function rememberScriptTerminal(dir: string, name: string, sessionId: string) {
  terminals = { ...terminals, [dir]: { ...terminals[dir], [name]: sessionId } };
  write(TERMINALS_KEY, terminals);
  emit();
}
