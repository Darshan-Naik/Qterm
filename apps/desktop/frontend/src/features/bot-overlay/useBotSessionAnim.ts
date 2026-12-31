import { useEffect, useState } from "react";
import { SessionActivity } from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import type { AnimateState, SessionState } from "@/store/ui";

export type BotSessionStatus = { status: AnimateState; failed: boolean };

/**
 * The live status of one session, for overlay windows that keep no workspace
 * store of their own.
 */
export function useBotSessionAnim(sessionId: string): BotSessionStatus {
  const [state, setState] = useState<BotSessionStatus>({ status: "none", failed: false });
  useEffect(() => {
    setState({ status: "none", failed: false });
    if (!sessionId) return;
    let heard = false;
    const off = EventsOn("session:activity", (next?: SessionState) => {
      if (next?.sessionId !== sessionId) return;
      heard = true;
      setState({ status: next.status, failed: !!next.failed });
    });
    void SessionActivity()
      .then((list) => {
        const now = ((list ?? []) as SessionState[]).find((s) => s.sessionId === sessionId);
        if (now && !heard) setState({ status: now.status, failed: !!now.failed });
      })
      .catch(() => undefined);
    return () => {
      heard = true;
      off?.();
    };
  }, [sessionId]);
  return state;
}
