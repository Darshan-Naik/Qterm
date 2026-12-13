import { useEffect, useRef, useState } from "react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import type { AnimateState } from "@/store/ui";

type Intent = { type?: string; sessionId?: string; payload?: { state?: string } };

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
    const off = EventsOn("hook:intent", (intent: Intent) => {
      if (intent?.type !== "animate" || intent.sessionId !== sessionId) return;
      const next = (intent.payload?.state || "none") as AnimateState;
      setAnim(next);
      if (next === "task_complete") turnEnded.current?.();
    });
    return () => off?.();
  }, [sessionId]);
  return anim;
}
