import { useSyncExternalStore } from "react";
import { Call } from "@wailsio/runtime";

const MAX_CACHED_TABS = 20;
const FRESH_MS = 250;

type SnapshotEntry = {
  url: string;
  capturedAt: number;
};

const cache = new Map<string, SnapshotEntry>();
const inflight = new Map<string, Promise<string | null>>();
const listeners = new Set<() => void>();

function emit() {
  for (const fn of listeners) fn();
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function preloadImage(url: string): Promise<void> {
  if (typeof Image === "undefined") return Promise.resolve();
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      if (typeof img.decode === "function") {
        void img.decode().then(() => resolve(), () => resolve());
      } else {
        resolve();
      }
    };
    img.onerror = () => resolve();
    img.src = url;
  });
}

function store(tabId: string, url: string) {
  if (cache.has(tabId)) cache.delete(tabId);
  cache.set(tabId, { url, capturedAt: Date.now() });
  while (cache.size > MAX_CACHED_TABS) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
    else break;
  }
  emit();
}

export function getCachedTabSnapshot(tabId: string | null): string | null {
  if (!tabId) return null;
  return cache.get(tabId)?.url ?? null;
}

export function isTabSnapshotFresh(tabId: string, maxAgeMs = FRESH_MS): boolean {
  const entry = cache.get(tabId);
  return !!entry && Date.now() - entry.capturedAt <= maxAgeMs;
}

export function clearTabSnapshot(tabId: string) {
  if (cache.delete(tabId)) emit();
}

/**
 * Capture a PNG data URL snapshot of the native page view for `tabId`.
 * Concurrent requests for the same tab share one in-flight call.
 */
export function captureTabSnapshot(tabId: string, opts?: { force?: boolean }): Promise<string | null> {
  if (!tabId) return Promise.resolve(null);
  if (!opts?.force && isTabSnapshotFresh(tabId)) {
    return Promise.resolve(cache.get(tabId)?.url ?? null);
  }
  const existing = inflight.get(tabId);
  if (existing) return existing;

  const task = (async () => {
    try {
      const url = (await Call.ByName("main.App.BrowserSnapshotDataURL", tabId)) as string | null;
      if (!url || !url.startsWith("data:image/")) return cache.get(tabId)?.url ?? null;
      await preloadImage(url);
      store(tabId, url);
      return url;
    } catch {
      return cache.get(tabId)?.url ?? null;
    } finally {
      inflight.delete(tabId);
    }
  })();

  inflight.set(tabId, task);
  return task;
}

export function useTabSnapshot(tabId: string | null): string | null {
  return useSyncExternalStore(
    subscribe,
    () => getCachedTabSnapshot(tabId),
    () => null
  );
}
