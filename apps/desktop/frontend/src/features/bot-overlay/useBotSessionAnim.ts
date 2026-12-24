import { useEffect, useRef, useState } from "react";
import { SessionActivity } from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import type { AnimateState, SessionState } from "@/store/ui";

/**
 * The live status of one session, for overlay windows that keep no workspace
 * store of their own. `onTurnEnded` fires when a turn completes.
 */
export function useBotSessionAnim(sessionId: string, onTurnEnded?: () => void): AnimateState {
  const [anim, setAnim] = useState<AnimateState>("none");
  const turnEnded = useRef(onTurnEnded);
  turnEnded.current = onTurnEnded;
  useEffect(() => {
    setAnim("none");
    if (!sessionId) return;
    let heard = false;
    const off = EventsOn("session:activity", (state?: SessionState) => {
      if (state?.sessionId !== sessionId) return;
      heard = true;
      setAnim(state.status);
      if (state.status === "task_complete") turnEnded.current?.();
    });
    void SessionActivity()
      .then((list) => {
        const now = ((list ?? []) as SessionState[]).find((s) => s.sessionId === sessionId);
        if (now && !heard) setAnim(now.status);
      })
      .catch(() => undefined);
    return () => {
      heard = true;
      off?.();
    };
  }, [sessionId]);
  return anim;
}
