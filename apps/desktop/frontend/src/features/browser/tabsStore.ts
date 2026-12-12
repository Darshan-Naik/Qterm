import { useSyncExternalStore } from "react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { BrowserListTabs } from "../../../wailsjs/go/main/App";
import type { BrowserTab } from "./types";

// Every open tab, across projects, kept in one place so the panel opens on
// its last answer and refreshes behind it. Structural changes (open, close,
// select) refetch the list; page state ("browser:tab") patches one tab in
// place, so a loading page never costs a round trip per progress tick.

const EMPTY: BrowserTab[] = [];
let tabs: BrowserTab[] = [];
const byProject = new Map<string, BrowserTab[]>();
const listeners = new Set<() => void>();
let started = false;
let fetchSeq = 0;

function publish(next: BrowserTab[]) {
  tabs = next;
  byProject.clear();
  for (const tab of next) {
    const list = byProject.get(tab.projectId);
    if (list) list.push(tab);
    else byProject.set(tab.projectId, [tab]);
  }
  for (const fn of listeners) fn();
}

export function refreshBrowserTabs() {
  const seq = ++fetchSeq;
  void BrowserListTabs("")
    .then((list) => {
      if (seq === fetchSeq) publish(((list as BrowserTab[] | null) ?? []).slice());
    })
    .catch(() => {
      /* keep the last answer */
    });
}

function patchTab(tab: BrowserTab) {
  const i = tabs.findIndex((t) => t.id === tab.id);
  if (i < 0) {
    refreshBrowserTabs();
    return;
  }
  // Selection is the list's business; keep the one we have.
  const next = tabs.slice();
  next[i] = { ...tab, focused: tabs[i].focused };
  publish(next);
}

function start() {
  if (started) return;
  started = true;
  EventsOn("browser:changed", () => refreshBrowserTabs());
  EventsOn("browser:tab", (tab: BrowserTab) => {
    if (tab && tab.id) patchTab(tab);
  });
  refreshBrowserTabs();
}

function subscribe(fn: () => void) {
  start();
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Tabs of one project, in open order. Stable until that list changes. */
export function useBrowserTabs(projectId: string | undefined): BrowserTab[] {
  return useSyncExternalStore(
    subscribe,
    () => (projectId ? (byProject.get(projectId) ?? EMPTY) : EMPTY),
    () => EMPTY
  );
}

/** Snapshot of currently known tabs for a project. */
export function getBrowserTabs(projectId: string): BrowserTab[] {
  start();
  return byProject.get(projectId) ?? EMPTY;
}

/** The tab a project's panel shows: its selected one, else the last. */
export function activeTabOf(list: BrowserTab[]): BrowserTab | null {
  return list.find((t) => t.focused) ?? list[list.length - 1] ?? null;
}

/** Select a tab locally before main answers, so switching feels instant. */
export function selectTabLocally(tabId: string) {
  const target = tabs.find((t) => t.id === tabId);
  if (!target) return;
  publish(
    tabs.map((t) =>
      t.projectId === target.projectId ? { ...t, focused: t.id === tabId } : t
    )
  );
}
