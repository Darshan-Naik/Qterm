import { useEffect, useSyncExternalStore } from "react";
import { BrowserDeleteHistory, BrowserHistory } from "../../../wailsjs/go/main/App";
import type { BrowserHistoryEntry } from "./types";

// Pages visited, newest first: the last answer at once, a fresh one behind it.
// The address bar and an empty tab show the same list.

const LOOK_BACK = 80;

let rows: BrowserHistoryEntry[] = [];
const listeners = new Set<() => void>();

function publish(next: BrowserHistoryEntry[]) {
  rows = next;
  for (const fn of listeners) fn();
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function refreshBrowserHistory() {
  void BrowserHistory(LOOK_BACK)
    .then((next) => publish(((next as BrowserHistoryEntry[] | null) ?? []).slice()))
    .catch(() => {
      /* keep the last answer */
    });
}

/** The pages visited, read again each time `active` turns on. */
export function useBrowserHistory(active: boolean): BrowserHistoryEntry[] {
  useEffect(() => {
    if (active) refreshBrowserHistory();
  }, [active]);
  return useSyncExternalStore(subscribe, () => rows);
}

export function forgetVisit(url: string) {
  publish(rows.filter((row) => row.url !== url));
  void BrowserDeleteHistory(url).catch(refreshBrowserHistory);
}
