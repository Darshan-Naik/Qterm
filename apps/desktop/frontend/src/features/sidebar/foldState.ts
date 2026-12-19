import { useSyncExternalStore } from "react";

/**
 * Folded sub-session parents and worktree groups in the left rail.
 * Per-device view state, so it lives in localStorage rather than config.
 */
const STORAGE_KEY = "qterm.sidebar.folded";

let folded: ReadonlySet<string> = load();
const listeners = new Set<() => void>();

function load(): ReadonlySet<string> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const ids = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : []);
  } catch {
    return new Set();
  }
}

function save() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...folded]));
  } catch {
    // Storage full or blocked: the fold still applies for this run.
  }
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function snapshot() {
  return folded;
}

export function toggleFolded(key: string) {
  const next = new Set(folded);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  folded = next;
  save();
  for (const fn of listeners) fn();
}

/** Every folded key. The set is replaced, never mutated, so it is safe as a memo dependency. */
export function useFoldedSet(): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, snapshot);
}

/** Fold key for a worktree group (sessions use their own id). */
export function worktreeFoldKey(cwd: string): string {
  return `wt:${cwd}`;
}

/** Whether one key is folded. Re-renders only when that answer changes. */
export function useIsFolded(key: string): boolean {
  return useSyncExternalStore(subscribe, () => folded.has(key));
}

/** Opens a folded key; a no-op when it is open already. */
export function unfold(key: string) {
  if (!folded.has(key)) return;
  toggleFolded(key);
}
