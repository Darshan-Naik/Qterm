export type TerminalLink =
  | { kind: "url"; href: string }
  | { kind: "file"; path: string }
  | { kind: "session"; href: string };

/** A session named by its in-app address, written bare in a terminal. */
export const SESSION_LINK_IN_TEXT = /qterm:\/\/session\/[A-Za-z0-9_-]+/;
const SESSION_LINK = new RegExp(`^${SESSION_LINK_IN_TEXT.source}$`);

/** Parse a terminal hyperlink into something Qterm can open safely. */
export function resolveTerminalLink(uri: string): TerminalLink | null {
  const trimmed = uri.trim();
  if (!trimmed) return null;
  // Only sessions: a link that starts work or adds a folder must not be one
  // click away in text any program can print.
  if (SESSION_LINK.test(trimmed)) return { kind: "session", href: trimmed };
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  switch (parsed.protocol) {
    case "http:":
    case "https:":
    case "mailto:":
      return { kind: "url", href: parsed.href };
    case "file:": {
      const path = fileURLToPath(parsed);
      return path ? { kind: "file", path } : null;
    }
    default:
      return null;
  }
}

function fileURLToPath(url: URL): string {
  // Another machine's file (ssh sessions print their own host name).
  if (url.hostname && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") return "";
  try {
    return decodeURIComponent(url.pathname);
  } catch {
    return "";
  }
}
