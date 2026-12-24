import type { NotchAlert } from "./types";

/**
 * Replies being written in the notch, by the session they are for. Kept
 * outside the alert so one outlives it: the notch empties whenever Qterm is
 * in front, and the session's next alert picks the text up again.
 */
export type ReplyDraft = {
  text: string;
  /** It keeps the alert up until it is sent or closed. */
  held: boolean;
};

const EMPTY: ReplyDraft = { text: "", held: false };
const drafts = new Map<string, ReplyDraft>();

const keyOf = (alert: NotchAlert) => alert.sessionId || alert.id;

/** The text an alert opens with: a reply that came back, else what was left. */
export function draftFor(alert: NotchAlert): ReplyDraft {
  if (alert.reply?.draft) return { text: alert.reply.draft, held: true };
  return drafts.get(keyOf(alert)) ?? EMPTY;
}

export function keepDraft(alert: NotchAlert, draft: ReplyDraft) {
  if (draft.text) drafts.set(keyOf(alert), draft);
  else drafts.delete(keyOf(alert));
}

/** Keeps the text for later, without holding the alert open for it. */
export function letDraftGo(alert: NotchAlert) {
  const { text } = drafts.get(keyOf(alert)) ?? draftFor(alert);
  keepDraft(alert, { text, held: false });
}

export function dropDraft(alert: NotchAlert) {
  drafts.delete(keyOf(alert));
}

/**
 * What tells one alert's card from the next. A session's alerts share a card,
 * so a half-written reply stays through the next one and never carries over
 * to another session. A reply that came back is a card of its own.
 */
export function cardKey(alert: NotchAlert): string {
  return alert.reply?.draft ? alert.id : keyOf(alert);
}
