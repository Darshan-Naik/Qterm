import { useCallback, useSyncExternalStore } from "react";

// Which worker is open beside each bot's chat; survives tab switches.
const openWorker = new Map<string, string>();
const listeners = new Set<() => void>();

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The worker session shown beside a bot's chat, and a setter (null closes it). */
export function useBotWorkerPane(botSessionId: string): [string | null, (id: string | null) => void] {
  const workerId = useSyncExternalStore(subscribe, () => openWorker.get(botSessionId) ?? null);
  const set = useCallback(
    (id: string | null) => {
      if (id) openWorker.set(botSessionId, id);
      else openWorker.delete(botSessionId);
      for (const fn of listeners) fn();
    },
    [botSessionId]
  );
  return [workerId, set];
}
