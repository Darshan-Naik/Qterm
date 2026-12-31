import { IN_PANEL_WINDOW } from "@/lib/panelWindow";
import { loadSessionActivity, saveSessionActivitySoon } from "@/lib/sessionActivity";
import { applySessionState } from "@/lib/sessionStates";
import { uiStore, type SessionState } from "@/store/ui";
import { SessionActivity } from "../../wailsjs/go/main/App";
import { EventsOn } from "../../wailsjs/runtime/runtime";

function apply(state: SessionState) {
  const before = uiStore.get();
  const next = applySessionState(before, state);
  uiStore.set(next);
  // The main window keeps the times: another one doesn't know every session.
  if (!IN_PANEL_WINDOW && next.sessionActivityAt !== before.sessionActivityAt) saveSessionActivitySoon();
}

/** Keep the store on what the app says each session's agent is doing. */
export function subscribeSessionStates(): () => void {
  uiStore.set({ sessionActivityAt: loadSessionActivity() });
  // A change that lands before the first answer is newer than it.
  const heard = new Set<string>();
  let stopped = false;
  const off = EventsOn("session:activity", (state?: SessionState) => {
    if (!state?.sessionId) return;
    heard.add(state.sessionId);
    apply(state);
  });
  void SessionActivity()
    .then((list) => {
      if (stopped) return;
      for (const state of (list ?? []) as SessionState[]) {
        if (!heard.has(state.sessionId)) apply(state);
      }
    })
    .catch(() => undefined);
  return () => {
    stopped = true;
    off?.();
  };
}
