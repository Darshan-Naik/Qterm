import { useSyncExternalStore } from "react";

export type ReviewNoteSide = "modified" | "original";

export type ReviewNote = {
  id: string;
  path: string;
  line: number;
  endLine?: number;
  side: ReviewNoteSide;
  text: string;
  codeSnippet?: string;
};

export type ReviewNoteInput = Omit<ReviewNote, "id">;

const EMPTY_NOTES: ReviewNote[] = [];

const notesByScope = new Map<string, ReviewNote[]>();
const listeners = new Set<() => void>();
let seq = 0;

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
    id: `rn-${Date.now()}-${++seq}`,
    path: input.path,
    line: input.line,
    endLine,
    side: input.side,
    text,
    codeSnippet: input.codeSnippet?.trimEnd() ? input.codeSnippet : undefined,
  };
  const current = notesByScope.get(scopeKey) ?? [];
  notesByScope.set(scopeKey, [...current, note]);
  emit();
  return note;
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

export function formatNoteLocation(note: Pick<ReviewNote, "path" | "line" | "endLine" | "side">): string {
  const range =
    note.endLine != null && note.endLine > note.line
      ? `${note.line}-${note.endLine}`
      : String(note.line);
  const suffix = note.side === "original" ? " (before changes)" : "";
  return `${note.path}:${range}${suffix}`;
}

function codeFenceFor(snippet: string): string {
  let fence = "```";
  while (snippet.includes(fence)) fence += "`";
  return fence;
}

export function formatReviewNotesPrompt(notes: readonly ReviewNote[]): string {
  if (notes.length === 0) return "";
  const header =
    notes.length === 1
      ? "Please address this code review note:"
      : "Please address these code review notes:";
  const sections = notes.map((note, idx) => {
    const loc = formatNoteLocation(note);
    const parts = [`${idx + 1}. \`${loc}\``];
    if (note.codeSnippet) {
      const fence = codeFenceFor(note.codeSnippet);
      parts.push(`${fence}\n${note.codeSnippet}\n${fence}`);
    }
    parts.push(note.text);
    return parts.join("\n");
  });
  return `${header}\n\n${sections.join("\n\n")}`;
}
