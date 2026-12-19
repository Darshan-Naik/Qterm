/** What the composer's state is when Enter or Escape is pressed. */
export type ComposerKeyState = {
  menuOpen: boolean;
  /** The agent is mid-turn (or paused on a decision). */
  busy: boolean;
  /** Something is typed or attached. */
  canSend: boolean;
  queuedCount: number;
};

export type EnterAction = "pick" | "send" | "send-queued" | "none";

/**
 * Enter picks the highlighted menu row; with nothing typed it hands the
 * agent the oldest queued message mid-turn; otherwise it sends (into the
 * running turn where the agent can take it, else queued behind it).
 */
export function enterAction(s: ComposerKeyState): EnterAction {
  if (s.menuOpen) return "pick";
  if (!s.canSend) return s.queuedCount > 0 ? "send-queued" : "none";
  return "send";
}

export type EscapeAction = "dismiss-menu" | "retract" | "interrupt" | "none";

/**
 * Escape closes the menu for the text as it stands (never the draft). While
 * the agent works it stops it; with the box empty the last message comes
 * back to be reworded if the agent hadn't used it yet.
 */
export function escapeAction(s: ComposerKeyState): EscapeAction {
  if (s.menuOpen) return "dismiss-menu";
  if (!s.busy) return "none";
  return s.canSend ? "interrupt" : "retract";
}

export type TabAction = "pick" | "suggest" | "queue" | "none";

/**
 * Tab picks the highlighted menu row; in an empty box it takes the agent's
 * suggestion; while the agent works it queues what is typed for after the
 * turn instead of steering it in.
 */
export function tabAction(s: ComposerKeyState & { suggestion: boolean; shift: boolean }): TabAction {
  if (s.menuOpen) return "pick";
  if (s.shift) return "none";
  if (s.busy && s.canSend) return "queue";
  if (!s.busy && !s.canSend && s.suggestion) return "suggest";
  return "none";
}
