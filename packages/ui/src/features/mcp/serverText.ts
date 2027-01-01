/** A server's settings as the text the editor shows, and back. */

export function linesToMap(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    out[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  return out;
}

export function mapToLines(map?: Record<string, string> | null): string {
  if (!map) return "";
  return Object.entries(map)
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
}

export const parseArgs = (text: string): string[] => splitArgs(text).args;

/** The words of a command line, and whether a quote in it is never closed. */
export function splitArgs(text: string): { args: string[]; open: boolean } {
  const out: string[] = [];
  let cur = "";
  let quote: '"' | "'" | null = null;
  let quoted = false; // "" is an argument too
  let escape = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (escape) {
      cur += ch;
      escape = false;
      continue;
    }
    if (ch === "\\" && quote !== "'") {
      escape = true;
      continue;
    }
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      quoted = true;
      continue;
    }
    if (/\s/.test(ch)) {
      if (cur.length > 0 || quoted) {
        out.push(cur);
        cur = "";
        quoted = false;
      }
      continue;
    }
    cur += ch;
  }
  if (cur.length > 0 || quoted) out.push(cur);
  return { args: out, open: quote !== null };
}

export function formatArgs(args?: string[] | null): string {
  if (!args || args.length === 0) return "";
  return args
    .map((a) => (a === "" || /[\s"'\\]/.test(a) ? `"${a.replace(/(["\\])/g, "\\$1")}"` : a))
    .join(" ");
}
