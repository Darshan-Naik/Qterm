import { useMemo } from "react";
import { useUI } from "@/store/ui";
import { startedLook, type StartedLook } from "./startedLook";

/** How a session another one started is getting on; null once it is gone. */
export function useStartedLook(sessionId: string | null): StartedLook | null {
  const session = useUI((s) => (sessionId ? s.sessions.find((x) => x.id === sessionId) : undefined));
  const state = useUI((s) => (sessionId ? s.sessionStates[sessionId] : undefined));
  return useMemo(() => (session ? startedLook(session, state) : null), [session, state]);
}
