/**
 * Something in the app tagged in a message with "@": a session, a project, or
 * an agent to give work to.
 *
 *   @session:<name>:<id>   @project:<name>:<id>   @agent:<name>:<agent>/<model>
 *
 * One plain-text form everywhere: what the box holds, what is sent, what the
 * agent reads and what its record gives back. So a tag survives being stashed,
 * queued, recalled or reloaded with nothing kept beside it. The id is what
 * counts; the name is there for whoever reads it. The agent is told what to do
 * with one in internal/chat/view_guide.go, and Go reads them in internal/prompttext.
 */
export type ReferenceKind = "session" | "project" | "agent";

/** Where a tag sits in a text. */
export type TextSpan = { raw: string; start: number; end: number };

export type Reference = TextSpan & {
  kind: ReferenceKind;
  id: string;
  /** The name as it was when tagged, made safe for the middle of a tag. */
  slug: string;
};

const MAX_SLUG_CHARS = 40;
/** What a tag may stand hard against. Captured, as older WebKit has no lookbehind. */
export const TAG_LEAD = String.raw`(^|[\s(\[{"'])`;
// A model's id may hold dots, slashes and brackets ("opus-5[effort=high,fast=true]").
const MODEL = String.raw`(?:[^\s,;!?)\[\]]|\[[^\]\s]*\])*(?:[A-Za-z0-9]|\[[^\]\s]*\])`;
const REFERENCE_RE = new RegExp(
  `${TAG_LEAD}@(?:(session|project):([^\\s:@]+):([A-Za-z0-9_-]+)|(agent):([^\\s:@]+):([A-Za-z0-9_-]+(?:/${MODEL})?))`,
  "g"
);

/** Every match of an expression that starts with `TAG_LEAD`, placed without it. */
export function tagMatches(text: string, re: RegExp): { match: RegExpExecArray; span: TextSpan }[] {
  return [...text.matchAll(re)].map((match) => {
    const start = match.index + match[1].length;
    const raw = match[0].slice(match[1].length);
    return { match: match as RegExpExecArray, span: { raw, start, end: start + raw.length } };
  });
}

function slugOf(name: string, kind: ReferenceKind): string {
  const slug = name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}.]+/gu, "-")
    .slice(0, MAX_SLUG_CHARS)
    .replace(/^[-.]+|[-.]+$/g, "");
  return slug || kind;
}

export function formatReference(kind: ReferenceKind, id: string, name: string): string {
  return `@${kind}:${slugOf(name, kind)}:${id}`;
}

/** An agent, on one of its models or on whichever it runs by default. */
export function agentReferenceId(adapterId: string, model?: string): string {
  return model ? `${adapterId}/${model}` : adapterId;
}

export function parseAgentReferenceId(id: string): { adapterId: string; model?: string } {
  const slash = id.indexOf("/");
  return slash < 0 ? { adapterId: id } : { adapterId: id.slice(0, slash), model: id.slice(slash + 1) };
}

export function parseReferences(text: string): Reference[] {
  return tagMatches(text, REFERENCE_RE).map(({ match, span }) => ({
    ...span,
    kind: (match[2] ?? match[5]) as ReferenceKind,
    slug: match[3] ?? match[6],
    id: match[4] ?? match[7],
  }));
}

// ── Pull requests ─────────────────────────────────────────────────────────
// Tagged with "#" by their address, which any agent can open and which says
// which repository they are in. One pasted in reads the same as one picked.

export type PullRequestReference = TextSpan & {
  number: number;
  /** "owner/name". */
  repo: string;
};

const PULL_REQUEST_RE = new RegExp(
  String.raw`${TAG_LEAD}https?://[^\s/]+/([\w.-]+/[\w.-]+)/pull/(\d+)(?![\w/?#])`,
  "g"
);

export function parsePullRequests(text: string): PullRequestReference[] {
  return tagMatches(text, PULL_REQUEST_RE).map(({ match, span }) => ({
    ...span,
    repo: match[2],
    number: Number(match[3]),
  }));
}

/** The text with each of these spans, in order, put as something shorter. */
export function replaceSpans<T extends TextSpan>(text: string, spans: readonly T[], as: (span: T) => string): string {
  let out = "";
  let from = 0;
  for (const span of spans) {
    out += text.slice(from, span.start) + as(span);
    from = span.end;
  }
  return out + text.slice(from);
}
