import type { ComposerAttachment } from "./attachments";
import type { ReviewNote } from "../../review/reviewNotes.ts";
import { setUnsaved } from "../../../lib/unsavedWork.ts";

/** What has been typed and attached but not sent in one session. */
export type ComposerDraft = {
  text: string;
  attachments: ComposerAttachment[];
  /** Comments on a diff its text tags. */
  notes: ReviewNote[];
};

const unsavedKey = (key: string) => `chat:${key}`;

const EMPTY: ComposerDraft = { text: "", attachments: [], notes: [] };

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
  const empty = !draft.text && draft.attachments.length === 0;
  if (empty) drafts.delete(key);
  else drafts.set(key, draft);
  setUnsaved(unsavedKey(key), !empty);
}

/**
 * A message half-written in a session that has since been closed is kept in
 * case it is reopened, but is no reason to hold an update's restart off.
 */
export function releaseDraft(key: string): void {
  setUnsaved(unsavedKey(key), false);
}
