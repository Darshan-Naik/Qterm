import type { ChatCommand } from "../types";

/** How many rows each menu shows at most. */
export const MAX_COMMAND_MATCHES = 50;
export const MAX_FILE_MATCHES = 30;

/**
 * "/" at the start or after whitespace, just before the caret and with no
 * space yet, is a command being chosen. Anywhere in the text, so a command
 * can go mid-message; a "/" inside a word (a path, a URL) is left alone.
 * Returns what was typed after the "/", or undefined.
 */
export function slashToken(text: string, caret: number): string | undefined {
  return /(^|\s)\/([^\s/]*)$/.exec(text.slice(0, caret))?.[2];
}

/** "@" followed by the start of a path, just before the caret: a file mention. */
export function mentionToken(text: string, caret: number): string | undefined {
  return /(^|\s)@([^\s@]*)$/.exec(text.slice(0, caret))?.[2];
}

/** Puts `inserted` in place of the token (and its sigil) that ends at the caret. */
export function replaceToken(
  text: string,
  caret: number,
  token: string,
  inserted: string
): { text: string; caret: number } {
  const start = caret - token.length - 1;
  return {
    text: `${text.slice(0, start)}${inserted}${text.slice(caret)}`,
    caret: start + inserted.length,
  };
}

/** Up/Down move through the menu and wrap at either end. */
export function wrapIndex(index: number, step: number, count: number): number {
  if (count <= 0) return 0;
  return (((index + step) % count) + count) % count;
}

/**
 * How well `query` matches `text`: higher is better, 0 is no match. A
 * prefix beats a word start, which beats a substring, which beats the
 * letters appearing in order.
 */
function matchScore(query: string, text: string): number {
  if (!query) return 1;
  const t = text.toLowerCase();
  if (t.startsWith(query)) return 4 - Math.min(0.9, (t.length - query.length) / 100);
  const at = t.indexOf(query);
  if (at > 0 && /[\s\-_./:]/.test(t[at - 1])) return 3;
  if (at >= 0) return 2;
  let i = 0;
  for (const ch of t) {
    if (ch === query[i]) i++;
    if (i === query.length) return 1;
  }
  return 0;
}

/** Commands for what was typed after "/": by name first, then by description. */
export function rankCommands(
  query: string,
  commands: readonly ChatCommand[],
  limit = MAX_COMMAND_MATCHES
): ChatCommand[] {
  const q = query.toLowerCase();
  const scored: { cmd: ChatCommand; score: number; order: number }[] = [];
  commands.forEach((cmd, order) => {
    const name = cmd.name.replace(/^\//, "");
    const byName = matchScore(q, name);
    const byDescription = q ? matchScore(q, cmd.description || "") * 0.4 : 0;
    const score = Math.max(byName, byDescription);
    if (score > 0) scored.push({ cmd, score, order });
  });
  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return scored.slice(0, limit).map((s) => s.cmd);
}

/**
 * Project files for what was typed after "@". Kept to this one function so
 * a different matcher can replace it in one place.
 */
export function rankPaths(query: string, paths: readonly string[], limit = MAX_FILE_MATCHES): string[] {
  const q = query.toLowerCase();
  if (!q) return paths.slice(0, limit);
  const scored: { path: string; score: number }[] = [];
  for (const path of paths) {
    const base = path.slice(path.lastIndexOf("/") + 1);
    // A hit on the file's own name counts for more than one on its folders.
    const score = Math.max(matchScore(q, base) * 2, matchScore(q, path));
    if (score > 0) scored.push({ path, score });
  }
  scored.sort((a, b) => b.score - a.score || a.path.length - b.path.length);
  return scored.slice(0, limit).map((s) => s.path);
}

/** A path's last segment, for the menu row. */
export function baseName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}
