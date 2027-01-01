import { createPathIndex, fuzzyRank, fuzzySearch, type FuzzyKey, type PathIndex } from "../../lib/fuzzy.ts";

/** A command as the menu ranks it. */
export type RankedCommand = { name: string; description?: string; argumentHint?: string };

/** How many rows each menu shows at most. */
export const MAX_COMMAND_MATCHES = 50;
export const MAX_FILE_MATCHES = 30;

/** The sign that opened the menu and what was typed after it. */
export type Trigger = { sign: "/" | "@" | "#"; query: string; start: number };

/**
 * The sign just before the caret and what follows it so far. Only at the start
 * of a word: a "/" in a path, an "@" in an address or a "#" in a link is left
 * alone. A "/" or "#" ends at a space, where its arguments or the rest of the
 * sentence begin. An "@" may go on ("@claude opus 5"), as names have spaces;
 * past one only a name typed out from its start still counts (see `rankNamed`),
 * or Enter at the end of a sentence would pick something instead of sending.
 */
export function readTrigger(before: string): Trigger | null {
  const match = /(?:^|\s)([/#])([^\s/#]*)$/.exec(before) ?? /(?:^|\s)(@)((?:[^\s@][^@\n]{0,48})?)$/.exec(before);
  if (!match) return null;
  const query = match[2];
  return { sign: match[1] as Trigger["sign"], query, start: before.length - query.length - 1 };
}

/** Puts `inserted` in place of what was typed from the sign to the caret. */
export function replaceTyped(
  text: string,
  { start }: Pick<Trigger, "start">,
  caret: number,
  inserted: string
): { text: string; caret: number } {
  return { text: text.slice(0, start) + inserted + text.slice(caret), caret: start + inserted.length };
}

/** Up/Down move through the menu and wrap at either end. */
export function wrapIndex(index: number, step: number, count: number): number {
  if (count <= 0) return 0;
  return (((index + step) % count) + count) % count;
}

// A command is found by its name first; what it says it does ranks under that.
const COMMAND_KEYS: FuzzyKey<RankedCommand>[] = [
  { text: (command) => command.name },
  { text: (command) => command.description, weight: 0.4 },
];

/** Commands for what was typed after "/": by name first, then by description. */
export function rankCommands<T extends RankedCommand>(query: string, commands: readonly T[]): T[] {
  return fuzzyRank(query, commands, { keys: COMMAND_KEYS, limit: MAX_COMMAND_MATCHES });
}

/** Searches a project's files for what was typed after "@". Made once per list. */
export function fileIndex(files: readonly string[]): PathIndex<string> {
  return createPathIndex(files, (path) => path);
}

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}.]+/gu, " ").trim();

/** Something found, and how well what was typed fits it: 1 is a name typed out. */
export type Scored<T> = { item: T; score: number };

/** Named things for a query under "@": fuzzy for a single word, and for several only what starts with just those. */
export function rankNamed<T>(query: string, items: readonly T[], keys: readonly FuzzyKey<T>[], limit: number): Scored<T>[] {
  if (!/\s/.test(query)) return fuzzySearch(query, items, { keys, limit });
  const typed = plain(query);
  return items
    .filter((item) => keys.some((key) => plain(key.text(item) ?? "").startsWith(typed)))
    .slice(0, limit)
    .map((item) => ({ item, score: 1 }));
}

/** Pull requests for what was typed after "#": the start of a number, or part of a title. */
export function matchPullRequests<T extends { number: number; title: string }>(query: string, prs: readonly T[]): T[] {
  const typed = plain(query);
  return prs.filter((pr) => String(pr.number).startsWith(query) || plain(pr.title).includes(typed));
}

/** Status text when "#" has no matching pull requests to show; null once there are matches. */
export function pullRequestEmptyNote(opts: {
  folder: string;
  query: string;
  matchedCount: number;
  hasData: boolean;
  available: boolean;
  isFetching: boolean;
}): string | null {
  if (!opts.folder) return "Pick a project to tag pull requests";
  if (opts.matchedCount > 0) return null;
  if (!opts.hasData && opts.isFetching) return "Loading pull requests…";
  if (opts.hasData && !opts.available) return "No pull requests. This project has no GitHub remote";
  return opts.query ? "No matching pull requests" : "No open pull requests";
}
