/** An address a link may open; null for a scheme the app doesn't follow. */
export function safeWebUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    return ["http:", "https:", "mailto:"].includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

/** The session a `qterm://session/<id>` link points at. */
export function sessionIdOfHref(raw: string): string | null {
  const id = /^qterm:\/\/session\/([^/?#\s]+)$/i.exec(raw.trim())?.[1];
  if (!id) return null;
  try {
    return decodeURIComponent(id).trim() || null;
  } catch {
    return id;
  }
}
