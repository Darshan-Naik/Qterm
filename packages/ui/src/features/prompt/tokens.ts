import { noteLocation, parseNoteMentions, parseNoteTags, type SentNote } from "../review/noteText.ts";
import { parseInvocations, type InvocationKind, type PromptNames } from "./invocations.ts";
import {
  parsePullRequests,
  parseReferences,
  TAG_LEAD,
  tagMatches,
  type ReferenceKind,
  type TextSpan,
} from "./references.ts";

/** What a message can tag. A new kind is a row in CHIP_LOOK too. */
export type PromptTokenKind = InvocationKind | ReferenceKind | "pr" | "file" | "comment";

export type PromptToken = TextSpan & {
  kind: PromptTokenKind;
  label: string;
  /** What it names: a session, a project, an agent, a pull request's address, a comment. */
  id?: string;
  /** For "file": as written, with its line when it has one. */
  path?: string;
  /** For "comment". */
  note?: SentNote;
  description?: string;
};

/** Finds the tags in a text, in order. */
export type ParseTokens = (text: string) => PromptToken[];

export type ParseOptions = {
  names?: PromptNames;
  /** It was sent, rather than still being written. */
  sent?: boolean;
  /**
   * The comments that go with it: by position for one that was sent
   * ("[comment 2]"), by id for one being written ("@comment:<id>").
   */
  notes?: readonly (SentNote & { id?: string })[];
};

export const NO_NAMES: PromptNames = { commands: new Map(), servers: new Map() };

// "@" and a path, quoted when it has spaces.
const FILE_RE = new RegExp(String.raw`${TAG_LEAD}@(?:"([^"\n]+)"|([^\s@"]+))`, "g");
/** Files known by a name with no dot or slash. Any other bare "@name" could be anyone's. */
const BARE_FILES = new Set(["Makefile", "Dockerfile", "Jenkinsfile", "Procfile", "Gemfile", "Rakefile", "Brewfile", "Justfile", "LICENSE", "README", "CHANGELOG"]);

const baseName = (path: string) => path.split("/").filter(Boolean).pop() ?? path;

function parseFiles(text: string): PromptToken[] {
  return tagMatches(text, FILE_RE).flatMap(({ match, span }) => {
    const quoted = match[2];
    const path = quoted ?? match[3].replace(/[.,;:!?)\]}"']+$/, "");
    if (quoted === undefined && !/[./]/.test(path) && !BARE_FILES.has(path)) return [];
    if (!path || /^[./]+$/.test(path)) return [];
    const end = quoted === undefined ? span.start + 1 + path.length : span.end;
    return [{ kind: "file" as const, raw: text.slice(span.start, end), start: span.start, end, path, label: baseName(path) }];
  });
}

const noteToken = (note: SentNote | undefined, { ref, ...at }: TextSpan & { ref: string }): PromptToken[] =>
  note ? [{ ...at, kind: "comment", id: ref, label: noteLocation({ ...note, path: baseName(note.path) }), note }] : [];

/** Everything a text tags. Where two readings overlap, the more particular one wins. */
export function parseTokens(text: string, { names = NO_NAMES, sent = false, notes }: ParseOptions = {}): PromptToken[] {
  const out: PromptToken[] = [];
  const add = (found: readonly PromptToken[]) => {
    const taken = out.slice();
    for (const token of found) {
      if (!taken.some((t) => token.start < t.end && t.start < token.end)) out.push(token);
    }
  };
  if (text.includes("@")) {
    add(parseReferences(text).map(({ slug, ...reference }) => ({ ...reference, label: slug })));
    if (notes && !sent) add(parseNoteTags(text).flatMap((at) => noteToken(notes.find((n) => n.id === at.ref), at)));
  }
  if (notes && sent) add(parseNoteMentions(text).flatMap((at) => noteToken(notes[Number(at.ref) - 1], at)));
  if (text.includes("/pull/")) {
    add(parsePullRequests(text).map(({ repo: _repo, number, ...at }) => ({ ...at, kind: "pr", id: at.raw, label: `#${number}` })));
  }
  add(parseInvocations(text, names, sent));
  if (text.includes("@")) add(parseFiles(text));
  return out.sort((a, b) => a.start - b.start);
}
