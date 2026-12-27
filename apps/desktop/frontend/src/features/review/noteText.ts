import type { ReviewNote } from "./reviewNotes.ts";

// Comments the user left on a diff, as part of a message to the agent. They
// travel as text under a marker line, so the chat can draw them as chips
// wherever the conversation is read back from. Where one is referred to in what
// the user typed, it is by its number:
//
//   Tidy up [comment 1] before we merge.
//
//   [Review comments · 2]
//   1. src/foo.ts:31-45, in commit 1a2b3c4: rename this
//      | const foo = 1;
//   2. src/bar.ts:8 (before changes): why was this dropped?
//   (Address each comment. …)
//
// In the message box, where they are still being arranged, each is a tag
// holding its id instead: "@comment:<id>".

/** A comment as a message carries it, which is all but the id it had here. */
export type SentNote = Omit<ReviewNote, "id">;

type Span = { raw: string; start: number; end: number };

const MARKER = /(?:^|\n)\[Review comments · \d+\]\n/;
const CLOSING = "(Address each comment. If you disagree with one, leave that code alone and say why.)";
const ITEM = /^\d+\. (.+?):(\d+)(?:-(\d+))?( \(before changes\))?(?:, in ([^:\n]+))?: (.*)$/;
/** Continuation lines of a comment, and the code it was left on, under its number. */
const INDENT = "   ";
const CODE = `${INDENT}|`;
const NOTE_TAG = /@comment:([A-Za-z0-9-]+)/g;
const NOTE_MENTION = /\[comment (\d+)\]/g;

/** "src/foo.ts:31-45". */
export function noteLocation(note: Pick<ReviewNote, "path" | "line" | "endLine">): string {
  const range = note.endLine && note.endLine > note.line ? `${note.line}-${note.endLine}` : String(note.line);
  return `${note.path}:${range}`;
}

function item(note: SentNote, i: number): string {
  const version = note.side === "original" ? " (before changes)" : "";
  // A colon ends the location.
  const context = note.context ? `, in ${note.context.replace(/[:\s]+/g, " ").trim()}` : "";
  const said = note.text.trim().split("\n").join(`\n${INDENT}`);
  const code = (note.codeSnippet ?? "").split("\n").map((line) => `\n${CODE} ${line}`).join("");
  return `${i + 1}. ${noteLocation(note)}${version}${context}: ${said}${note.codeSnippet ? code : ""}`;
}

/** The message with the comments under it. */
export function withReviewNotes(message: string, notes: readonly SentNote[]): string {
  if (notes.length === 0) return message;
  return [
    ...(message.trim() ? [message.trim(), ""] : []),
    `[Review comments · ${notes.length}]`,
    ...notes.map(item),
    CLOSING,
  ].join("\n");
}

/** What the user typed and the comments that went with it. Text with none, or that only looks like it has some, comes back whole. */
export function parseReviewNotes(text: string): { message: string; notes: SentNote[] } {
  const whole = { message: text, notes: [] };
  const marker = MARKER.exec(text);
  if (!marker) return whole;
  const block = text.slice(marker.index + marker[0].length).trimEnd();
  if (!block.endsWith(CLOSING)) return whole;
  const notes: SentNote[] = [];
  for (const line of block.slice(0, -CLOSING.length).trimEnd().split("\n")) {
    const last = notes[notes.length - 1];
    const match = ITEM.exec(line);
    if (match) {
      notes.push({
        path: match[1],
        line: Number(match[2]),
        endLine: match[3] ? Number(match[3]) : undefined,
        side: match[4] ? "original" : "modified",
        context: match[5],
        text: match[6],
      });
    } else if (last && line.startsWith(CODE)) {
      const code = line.slice(CODE.length).replace(/^ /, "");
      last.codeSnippet = last.codeSnippet === undefined ? code : `${last.codeSnippet}\n${code}`;
    } else if (last && line.startsWith(INDENT)) {
      last.text += `\n${line.slice(INDENT.length)}`;
    } else if (last && !line.trim()) {
      last.text += "\n";
    } else {
      return whole;
    }
  }
  return notes.length > 0 ? { message: text.slice(0, marker.index).trim(), notes } : whole;
}

function spans(text: string, re: RegExp): (Span & { ref: string })[] {
  return [...text.matchAll(re)].map((match) => ({
    ref: match[1],
    raw: match[0],
    start: match.index,
    end: match.index + match[0].length,
  }));
}

/** "[comment 2]" in a sent message; `ref` is its number. */
export const parseNoteMentions = (text: string) => spans(text, NOTE_MENTION);

export const withoutNoteMentions = (text: string) => text.replace(NOTE_MENTION, "");

// ── In the message box ────────────────────────────────────────────────────

export const noteTag = (id: string): string => `@comment:${id}`;

/** "@comment:<id>" in a draft; `ref` is the id. */
export const parseNoteTags = (text: string) => spans(text, NOTE_TAG);

/**
 * A draft as it is sent: its tags as numbers, the comments they stand for under
 * it. A tag for one that is gone is left out.
 */
export function packReviewNotes(draft: string, notes: readonly ReviewNote[]): string {
  const used: ReviewNote[] = [];
  const message = draft.replace(NOTE_TAG, (_raw, id: string) => {
    const note = notes.find((candidate) => candidate.id === id);
    if (!note) return "";
    if (!used.includes(note)) used.push(note);
    return `[comment ${used.indexOf(note) + 1}]`;
  });
  return withReviewNotes(message, used);
}

/** …and a sent message back as a draft. `keep` files each comment and gives back the id it goes by. */
export function unpackReviewNotes(text: string, keep: (note: SentNote) => string): string {
  const { message, notes } = parseReviewNotes(text);
  if (notes.length === 0) return text;
  const tags = notes.map((note) => noteTag(keep(note)));
  const mentioned = new Set<number>();
  const draft = message.replace(NOTE_MENTION, (raw, n: string) => {
    const at = Number(n) - 1;
    if (!tags[at]) return raw;
    mentioned.add(at);
    return tags[at];
  });
  return [draft, ...tags.filter((_tag, i) => !mentioned.has(i))].filter(Boolean).join(" ");
}
