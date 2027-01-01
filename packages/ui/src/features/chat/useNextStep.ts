import { useCallback, useMemo, useState } from "react";
import { currentNextStep } from "./turnCalls";
import type { ChatItem } from "./types";

// Waved away, a question stays away when its tab is left and shown again.
const dismissedIds = new Set<string>();

/** The question the agent's last turn ended on, until it is answered or dismissed. */
export function useNextStep(sessionId: string, items: ChatItem[], busy: boolean) {
  const [, redraw] = useState(0);
  const item = useMemo(() => currentNextStep(items, busy), [items, busy]);
  const key = item ? `${sessionId}\n${item.id}` : "";
  const dismiss = useCallback(() => {
    dismissedIds.add(key);
    redraw((n) => n + 1);
  }, [key]);
  return { nextStep: item && !dismissedIds.has(key) ? item : null, dismissNextStep: dismiss };
}
