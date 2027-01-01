import { useCallback, useRef, useState } from "react";
import type { Inspector } from "./inspectorContext";

/** Long enough to be seen turning when the answers were at hand. */
const AT_LEAST_MS = 400;

/** What the sections on show can read again, and the button that asks them all. */
export function useRefreshers() {
  const all = useRef(new Set<() => unknown>());
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = useCallback<Inspector["onRefresh"]>((fn) => {
    all.current.add(fn);
    return () => all.current.delete(fn);
  }, []);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    const wait = new Promise((resolve) => window.setTimeout(resolve, AT_LEAST_MS));
    // Each section says itself what went wrong in it.
    await Promise.allSettled([wait, ...[...all.current].map(async (fn) => fn())]);
    setRefreshing(false);
  }, []);

  return { onRefresh, refresh, refreshing };
}
