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

export function sessionMatchesQuery(
  session: { name?: string; cwd?: string },
  query: string
): boolean {
  if (!query) return true;
  return textMatchesQuery(session.name, query) || textMatchesQuery(session.cwd, query);
}

export function projectMatchesSidebarQuery(
  project: { id: string; name?: string; path?: string },
  sessions: { projectId: string; name?: string; cwd?: string }[],
  query: string
): boolean {
  if (!query) return true;
  if (textMatchesQuery(project.name, query) || textMatchesQuery(project.path, query)) return true;
  return sessions.some(
    (session) => session.projectId === project.id && sessionMatchesQuery(session, query)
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
