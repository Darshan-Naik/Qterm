import { useSyncExternalStore } from "react";

export type ReviewNoteSide = "modified" | "original";

export type ReviewNote = {
  id: string;
  path: string;
  line: number;
  endLine?: number;
  side: ReviewNoteSide;
  text: string;
  /** The lines it was left on, up to MAX_QUOTED_LINES of them. */
  codeSnippet?: string;
  /** What the diff was of, e.g. "commit 1a2b3c4". */
  context?: string;
};

/** The most lines a note quotes; past this its location is enough. */
export const MAX_QUOTED_LINES = 30;

export type ReviewNoteInput = Omit<ReviewNote, "id">;

const EMPTY_NOTES: ReviewNote[] = [];

const notesByScope = new Map<string, ReviewNote[]>();
const listeners = new Set<() => void>();
let seq = 0;

export const newNoteId = (): string => `rn-${Date.now()}-${++seq}`;

function emit() {
  for (const fn of listeners) fn();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getReviewNotes(scopeKey: string): ReviewNote[] {
  if (!scopeKey) return EMPTY_NOTES;
  return notesByScope.get(scopeKey) ?? EMPTY_NOTES;
}

export function useReviewNotes(scopeKey: string): ReviewNote[] {
  return useSyncExternalStore(
    subscribe,
    () => getReviewNotes(scopeKey),
    () => EMPTY_NOTES,
  );
}

export function addReviewNote(scopeKey: string, input: ReviewNoteInput): ReviewNote | null {
  const text = input.text.trim();
  if (!scopeKey || !text) return null;
  const endLine =
    input.endLine != null && input.endLine > input.line ? input.endLine : undefined;
  const note: ReviewNote = {
    id: newNoteId(),
    path: input.path,
    line: input.line,
    endLine,
    side: input.side,
    text,
    codeSnippet: input.codeSnippet?.trimEnd() ? input.codeSnippet : undefined,
    context: input.context,
  };
  const current = notesByScope.get(scopeKey) ?? [];
  notesByScope.set(scopeKey, [...current, note]);
  emit();
  return note;
}

/** Rewrites a note's text; emptied, it goes. */
export function updateReviewNote(scopeKey: string, id: string, text: string): void {
  const trimmed = text.trim();
  if (!trimmed) {
    removeReviewNote(scopeKey, id);
    return;
  }
  const current = notesByScope.get(scopeKey);
  if (!current?.some((n) => n.id === id)) return;
  notesByScope.set(
    scopeKey,
    current.map((n) => (n.id === id ? { ...n, text: trimmed } : n)),
  );
  emit();
}

export function removeReviewNote(scopeKey: string, id: string): void {
  const current = notesByScope.get(scopeKey);
  if (!current || current.length === 0) return;
  const next = current.filter((n) => n.id !== id);
  if (next.length === current.length) return;
  if (next.length === 0) notesByScope.delete(scopeKey);
  else notesByScope.set(scopeKey, next);
  emit();
}

export function clearReviewNotes(scopeKey: string, ids?: readonly string[]): void {
  const current = notesByScope.get(scopeKey);
  if (!current || current.length === 0) return;
  if (!ids) {
    notesByScope.delete(scopeKey);
    emit();
    return;
  }
  const drop = new Set(ids);
  const next = current.filter((n) => !drop.has(n.id));
  if (next.length === current.length) return;
  if (next.length === 0) notesByScope.delete(scopeKey);
  else notesByScope.set(scopeKey, next);
  emit();
}

/** "Line 4" or "Lines 4–9", and which version of the file they are in. */
export function noteLines(note: Pick<ReviewNote, "line" | "endLine" | "side">): string {
  const where = note.endLine && note.endLine > note.line ? `Lines ${note.line}–${note.endLine}` : `Line ${note.line}`;
  return note.side === "original" ? `${where} (before changes)` : where;
}
