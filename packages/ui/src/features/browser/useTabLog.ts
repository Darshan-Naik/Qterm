import { useCallback, useEffect, useRef, useState } from "react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";

/**
 * A tab's console or network log, read again when something is added to it.
 * `load` must be stable. Not `live`, it holds what it has and catches up after.
 */
export function useTabLog<T>(tabId: string, load: (tabId: string) => Promise<T[]>, live = true) {
  const [entries, setEntries] = useState<T[]>([]);
  const wanted = useRef(tabId);

  const refresh = useCallback(async () => {
    const rows = await load(tabId).catch(() => null);
    if (rows && wanted.current === tabId) setEntries(rows);
  }, [tabId, load]);

  useEffect(() => {
    wanted.current = tabId;
    setEntries([]);
  }, [tabId]);

  useEffect(() => {
    if (!live) return;
    void refresh();
    return EventsOn("browser:logs", (id: string) => {
      if (id === tabId) void refresh();
    });
  }, [tabId, refresh, live]);

  return { entries, setEntries, refresh };
}
