import { noteTag } from "@/features/review/noteText";
import type { ReviewNote } from "@/features/review/reviewNotes";
import { appendText } from "./attachments";
import { readDraft, writeDraft } from "./composerDrafts";

/** What "qterm:chat-insert" carries: text for a chat's message box, and the comments its tags stand for. */
export type ChatInsert = { sessionId?: string; text?: string; notes?: readonly ReviewNote[] };

/** How long a chat being opened may take to have a box to type in. */
const FOCUS_TRIES = 20;
const FOCUS_EVERY_MS = 50;

/** Puts comments on a diff in a chat's message box, as chips, to go with whatever the user writes there. */
export function addNotesToChat(sessionId: string, notes: readonly ReviewNote[]): void {
  const text = notes.map((note) => noteTag(note.id)).join(" ");
  const detail: ChatInsert = { sessionId, text, notes };
  // Answered (prevented) by the chat when it is on screen.
  if (!window.dispatchEvent(new CustomEvent("qterm:chat-insert", { detail, cancelable: true }))) return;
  const draft = readDraft(sessionId);
  writeDraft(sessionId, { ...draft, text: appendText(draft.text, text), notes: [...draft.notes, ...notes] });
}

/** Puts the cursor in a chat's message box, once it has one. */
export function focusComposer(sessionId: string, tries = FOCUS_TRIES): void {
  const box = document.querySelector<HTMLElement>(
    `[data-chat="panel"][data-session-id="${CSS.escape(sessionId)}"] [data-chat="composer"] [role="textbox"]`
  );
  if (box) box.focus();
  else if (tries > 0) window.setTimeout(() => focusComposer(sessionId, tries - 1), FOCUS_EVERY_MS);
}
