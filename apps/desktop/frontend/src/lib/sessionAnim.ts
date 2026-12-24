import { uiStore, type AnimateState } from "@/store/ui";
import { isWorkingState } from "@/lib/workingStates";
import { AckSessionAttention, SeenSession } from "../../wailsjs/go/main/App";

export function isWorkingAnim(state: AnimateState | undefined) {
  return isWorkingState(state);
}

/**
 * The user typed in that terminal, which answers whatever asked for them there.
 * The app settles it and reports the session's new state.
 */
export function dismissSessionFeedback(sessionId: string) {
  const status = sessionId && uiStore.get().paneAnimations[sessionId];
  if (status !== "action_required" && status !== "task_complete") return;
  void AckSessionAttention(sessionId).catch(() => undefined);
}

/**
 * The user looked at the session: a finished turn, or a terminal's own
 * notification, is no longer news. A question stays until it is answered.
 */
export function dismissSessionComplete(sessionId: string) {
  const state = sessionId ? uiStore.get().sessionStates[sessionId] : undefined;
  if (!state || (!state.unread && !state.flagged)) return;
  void SeenSession(sessionId).catch(() => undefined);
}
