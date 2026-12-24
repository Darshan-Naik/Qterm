import { useEffect, useMemo, useRef, useState } from "react";
import { useUI } from "@/store/ui";
import { agentActivityKey, deriveAgentActivity } from "@/lib/agentActivity";
import { SetAgentActivity } from "../../wailsjs/go/main/App";
import { EventsOn } from "../../wailsjs/runtime/runtime";

type ChatWorkingEvent = {
  type?: string;
  sessionId?: string;
  working?: boolean;
  state?: { working?: boolean };
};

/**
 * Push cross-project agent activity (needs-input, done, running) to Go so the
 * macOS menu-bar icon and quit guard always reflect live session state.
 */
export function useAgentActivity(): void {
  const sessions = useUI((s) => s.sessions);
  const projects = useUI((s) => s.projects);
  const paneAnimations = useUI((s) => s.paneAnimations);
  const sessionNoticeAt = useUI((s) => s.sessionNoticeAt);
  const [chatWorkingIds, setChatWorkingIds] = useState<ReadonlySet<string>>(() => new Set());
  const lastKeyRef = useRef<string | null>(null);

  useEffect(() => {
    const off = (EventsOn as any)("chat:event", (ev: ChatWorkingEvent) => {
      const sid = ev?.sessionId;
      if (!sid) return;
      let nextWorking: boolean | null = null;
      if (ev.type === "working" && typeof ev.working === "boolean") {
        nextWorking = ev.working;
      } else if ((ev.type === "state" || ev.type === "meta") && ev.state && typeof ev.state.working === "boolean") {
        nextWorking = ev.state.working;
      } else if (ev.type === "cleared" || ev.type === "error") {
        nextWorking = false;
      }
      if (nextWorking === null) return;
      setChatWorkingIds((prev) => {
        const has = prev.has(sid);
        if (has === nextWorking) return prev;
        const next = new Set(prev);
        if (nextWorking) next.add(sid);
        else next.delete(sid);
        return next;
      });
    });
    return () => {
      if (typeof off === "function") off();
    };
  }, []);

  const activity = useMemo(
    () =>
      deriveAgentActivity({
        sessions,
        projects,
        paneAnimations,
        sessionNoticeAt,
        chatWorkingIds,
      }),
    [sessions, projects, paneAnimations, sessionNoticeAt, chatWorkingIds],
  );

  useEffect(() => {
    const key = agentActivityKey(activity);
    if (lastKeyRef.current === key) return;
    lastKeyRef.current = key;
    void SetAgentActivity(activity as any).catch(() => undefined);
  }, [activity]);
}
