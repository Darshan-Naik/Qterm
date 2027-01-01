import { useEffect, useSyncExternalStore } from "react";
import { uiStore } from "@/store/ui";
import { SessionViewLocked } from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";

// Bot and orchestrator sessions stay in chat. Cached per session so pane chrome reads a
// boolean; refreshed when ownership can change, never on the typing path.
const locks = new Map<string, boolean>();
const inflight = new Set<string>();
const listeners = new Set<() => void>();
let subscribed = false;

function emit() {
  for (const l of listeners) l();
}

function fetchLock(sessionId: string) {
  if (!sessionId || inflight.has(sessionId)) return;
  inflight.add(sessionId);
  void SessionViewLocked(sessionId)
    .then((v) => {
      const next = !!v;
      if (locks.get(sessionId) === next) return;
      locks.set(sessionId, next);
      emit();
    })
    .catch(() => undefined)
    .finally(() => inflight.delete(sessionId));
}

function ensureSubscribed() {
  if (subscribed) return;
  subscribed = true;
  const refreshAll = () => {
    const liveIds = new Set(uiStore.get().sessions.map((s) => s.id));
    for (const id of Array.from(locks.keys())) {
      if (!liveIds.has(id)) {
        locks.delete(id);
        continue;
      }
      fetchLock(id);
    }
  };
  EventsOn("bots:changed", refreshAll);
  EventsOn("orchestrators:changed", refreshAll);
  EventsOn("sessions:changed", refreshAll);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Fresh answer from Go: whether the session must stay in chat view. */
export async function isSessionViewLocked(sessionId: string): Promise<boolean> {
  try {
    const locked = !!(await SessionViewLocked(sessionId));
    if (locks.get(sessionId) !== locked) {
      locks.set(sessionId, locked);
      emit();
    }
    return locked;
  } catch {
    return locks.get(sessionId) ?? false;
  }
}

/** Cached view lock for chrome that hides the chat/terminal switch. */
export function useSessionViewLocked(sessionId: string): boolean {
  useEffect(() => {
    ensureSubscribed();
    if (!locks.has(sessionId)) fetchLock(sessionId);
  }, [sessionId]);
  return useSyncExternalStore(subscribe, () => locks.get(sessionId) ?? false);
}
