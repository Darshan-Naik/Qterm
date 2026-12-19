import { fuzzyMatches } from "../../lib/fuzzy.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

/** Trimmed, lowercased query. Empty means the rail is unfiltered. */
export function normalizeSidebarQuery(raw: string): string {
  return raw.trim().toLowerCase();
}

export function textMatchesQuery(text: string | undefined, query: string): boolean {
  if (!query) return true;
  return fuzzyMatches(query, text || "");
}

/** No conversation matches, shared so memo deps stay stable. */
export const NO_CONTENT_MATCHES: ReadonlySet<string> = new Set();

/** Shorter queries would match nearly every conversation. */
export const CONTENT_SEARCH_MIN = 3;

export type ContentSearchResult = { query: string; ids: ReadonlySet<string> };
export type ContentMatches = { ids: ReadonlySet<string>; pending: boolean };

/**
 * What the conversation search says about `query` right now: its matches
 * once they are in, or pending while an older query's are all there is.
 */
export function contentMatchesFor(query: string, result: ContentSearchResult): ContentMatches {
  if (query.length < CONTENT_SEARCH_MIN) return { ids: NO_CONTENT_MATCHES, pending: false };
  if (result.query !== query) return { ids: NO_CONTENT_MATCHES, pending: true };
  return { ids: result.ids, pending: false };
}

export function sessionMatchesQuery(
  session: { id?: string; name?: string; cwd?: string },
  query: string,
  contentIds: ReadonlySet<string> = NO_CONTENT_MATCHES
): boolean {
  if (!query) return true;
  return (
    textMatchesQuery(session.name, query) ||
    textMatchesQuery(session.cwd, query) ||
    (!!session.id && contentIds.has(session.id))
  );
}

/** Matched only by what was said in it, not by its name or folder. */
export function matchedOnlyInConversation(
  session: { id: string; name?: string; cwd?: string },
  query: string,
  contentIds: ReadonlySet<string>
): boolean {
  return !!query && contentIds.has(session.id) && !sessionMatchesQuery(session, query);
}

export function projectMatchesSidebarQuery(
  project: { id: string; name?: string; path?: string },
  sessions: { id?: string; projectId: string; name?: string; cwd?: string }[],
  query: string,
  contentIds: ReadonlySet<string> = NO_CONTENT_MATCHES
): boolean {
  if (!query) return true;
  if (textMatchesQuery(project.name, query) || textMatchesQuery(project.path, query)) return true;
  return sessions.some(
    (session) => session.projectId === project.id && sessionMatchesQuery(session, query, contentIds)
  );
}

/**
 * Short age for a session row, from when it was started.
 * Clock times stay elsewhere; this is a duration, not a timestamp.
 */
export function formatSessionAge(createdAt: string | undefined, now: number): string {
  if (!createdAt) return "";
  const then = Date.parse(createdAt);
  if (!Number.isFinite(then)) return "";
  const delta = now - then;
  if (delta < 45_000) return "now";
  if (delta < HOUR) return `${Math.max(1, Math.floor(delta / MINUTE))}m`;
  if (delta < DAY) return `${Math.max(1, Math.floor(delta / HOUR))}h`;
  if (delta < 14 * DAY) return `${Math.max(1, Math.floor(delta / DAY))}d`;
  if (delta < 60 * DAY) return `${Math.max(1, Math.floor(delta / WEEK))}w`;
  const months = Math.floor(delta / (30 * DAY));
  if (months < 24) return `${Math.max(1, months)}mo`;
  return `${Math.max(1, Math.floor(months / 12))}y`;
}
