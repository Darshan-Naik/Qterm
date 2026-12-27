import { useCallback, useSyncExternalStore } from "react";

// Which session is open beside each chat (a bot's worker, a delegated task);
// survives tab switches.
const beside = new Map<string, string>();
const listeners = new Set<() => void>();

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function put(sessionId: string, id: string | null) {
  if (id) beside.set(sessionId, id);
  else beside.delete(sessionId);
  for (const fn of listeners) fn();
}

/** Opens a session beside a chat, or closes it when it is the one open. */
export function toggleSessionBeside(sessionId: string, id: string) {
  put(sessionId, beside.get(sessionId) === id ? null : id);
}

/** The session shown beside a chat, and a setter (null closes it). */
export function useSessionBeside(sessionId: string): [string | null, (id: string | null) => void] {
  const id = useSyncExternalStore(subscribe, () => beside.get(sessionId) ?? null);
  const set = useCallback((next: string | null) => put(sessionId, next), [sessionId]);
  return [id, set];
}
