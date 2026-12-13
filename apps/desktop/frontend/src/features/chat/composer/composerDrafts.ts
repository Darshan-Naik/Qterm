import type { ComposerAttachment } from "./attachments";

/** What has been typed and attached but not sent in one session. */
export type ComposerDraft = { text: string; attachments: ComposerAttachment[] };

const EMPTY: ComposerDraft = { text: "", attachments: [] };

/**
 * Unsent drafts per session. Outside React because the composer unmounts
 * when its tab is switched away from, and a half-written message (and its
 * attachments) has to be there on the way back.
 */
const drafts = new Map<string, ComposerDraft>();

export function readDraft(key: string | undefined): ComposerDraft {
  return (key && drafts.get(key)) || EMPTY;
}

export function writeDraft(key: string | undefined, draft: ComposerDraft): void {
  if (!key) return;
  if (!draft.text && draft.attachments.length === 0) drafts.delete(key);
  else drafts.set(key, draft);
}
