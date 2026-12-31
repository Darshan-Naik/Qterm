import { useEffect } from "react";
import { ListProjects, ListSessions } from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { subscribeSessionStates } from "@/app/subscribeSessionStates";
import { uiStore, type ProjectInfo, type SessionInfo } from "@/store/ui";

/** Fills a secondary window's projects and sessions. Config and zoom come from BaseProviders. */
export function usePanelHydration() {
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const [projs, sess] = await Promise.all([ListProjects(), ListSessions()]);
        if (!alive) return;
        uiStore.set({
          projects: ((projs as ProjectInfo[]) || []).slice(),
          sessions: ((sess as SessionInfo[]) || []).slice(),
          uiReady: true,
        });
      } catch {
        /* ignore */
      }
    };
    void load();
    const offSessions = EventsOn("sessions:changed", () => {
      void ListSessions()
        .then((sess) => {
          if (alive) uiStore.set({ sessions: ((sess as SessionInfo[]) || []).slice() });
        })
        .catch(() => undefined);
    });
    // What each agent is at, for the orbs of the sessions it shows.
    const offStates = subscribeSessionStates();
    return () => {
      alive = false;
      offStates();
      offSessions?.();
    };
  }, []);
}
