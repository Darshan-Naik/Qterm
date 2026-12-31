/** What the composer's state is when Enter, Escape or Tab is pressed and no menu took the key. */
export type ComposerKeyState = {
  /** The agent is mid-turn (or paused on a decision). */
  busy: boolean;
  /** Something is typed or attached. */
  canSend: boolean;
  queuedCount: number;
};

export type EnterAction = "send" | "send-queued" | "none";

/**
 * With nothing typed Enter hands the agent the oldest queued message
 * mid-turn; otherwise it sends (into the running turn where the agent can
 * take it, else queued behind it).
 */
export function enterAction(s: ComposerKeyState): EnterAction {
  if (!s.canSend) return s.queuedCount > 0 ? "send-queued" : "none";
  return "send";
}

export type EscapeAction = "retract" | "interrupt" | "none";

/**
 * While the agent works Escape stops it; with the box empty the last message
 * comes back to be reworded if the agent hadn't used it yet.
 */
export function escapeAction(s: ComposerKeyState): EscapeAction {
  if (!s.busy) return "none";
  return s.canSend ? "interrupt" : "retract";
}

export type RecallState = {
  key: string;
  text: string;
  selectionStart: number;
  selectionEnd: number;
  /** An earlier message is in the box, not one being written. */
  recalling: boolean;
};

/**
 * Up and Down go through earlier messages the way a shell does. In a message
 * of several lines they move the caret as usual until it is on the first or
 * the last one. Up starts recalling only from an empty box so it never
 * replaces text being written.
 */
export function recallAction(s: RecallState): "older" | "newer" | "none" {
  if (s.key === "ArrowUp") {
    const empty = s.text === "";
    return (s.recalling && !s.text.slice(0, s.selectionStart).includes("\n")) || empty ? "older" : "none";
  }
  if (s.key === "ArrowDown" && s.recalling) return s.text.slice(s.selectionEnd).includes("\n") ? "none" : "newer";
  return "none";
}

export type TabAction = "suggest" | "queue" | "none";

/**
 * In an empty box Tab takes the agent's suggestion; while the agent works it
 * queues what is typed for after the turn instead of steering it in.
 */
export function tabAction(s: ComposerKeyState & { suggestion: boolean; shift: boolean }): TabAction {
  if (s.shift) return "none";
  if (s.busy && s.canSend) return "queue";
  if (!s.busy && !s.canSend && s.suggestion) return "suggest";
  return "none";
}
