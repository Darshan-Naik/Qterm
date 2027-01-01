// What a link or picture in a document points at. Pure, so it can be tested.

export type MarkdownLink =
  | { kind: "web"; url: string }
  | { kind: "anchor"; id: string }
  /** A file, from the document's own folder or absolute. */
  | { kind: "file"; path: string; line?: number };

function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** Null for a scheme nothing here opens. */
export function classifyLink(href: string): MarkdownLink | null {
  const raw = href.trim();
  if (!raw) return null;
  if (raw.startsWith("#")) return { kind: "anchor", id: decode(raw.slice(1)) };
  if (/^(?:https?|mailto):/i.test(raw)) return { kind: "web", url: raw };
  if (raw.startsWith("//")) return { kind: "web", url: `https:${raw}` };
  const file = /^file:\/\/(?:localhost)?(\/.*)$/i.exec(raw)?.[1];
  if (!file && /^[a-z][a-z0-9+.-]*:/i.test(raw)) return null;
  const [beforeHash, hash = ""] = (file ?? raw).split("#", 2);
  const path = decode(beforeHash.split("?", 1)[0]);
  if (!path) return null;
  const line = Number(/^L(\d+)/i.exec(hash)?.[1]) || undefined;
  return line ? { kind: "file", path, line } : { kind: "file", path };
}

/**
 * A path written in a document, from where the document is. "" when it climbs
 * out of the folder the document's own path starts in.
 */
export function resolveFrom(documentPath: string, path: string): string {
  if (path.startsWith("/")) return path;
  const absolute = documentPath.startsWith("/");
  const parts = documentPath.split("/").filter(Boolean).slice(0, -1);
  for (const part of path.split("/")) {
    if (!part || part === ".") continue;
    if (part !== "..") parts.push(part);
    else if (parts.pop() === undefined) return "";
  }
  return (absolute ? "/" : "") + parts.join("/");
}

/** The id GitHub gives a heading, which is what links to it are written with. */
export function headingId(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, "")
    .replace(/\s/g, "-");
}

/** A document's front matter as a code block: read as markdown it turns into a heading. */
export function frontMatterAsCode(source: string): string {
  const m = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(source);
  return m ? `\`\`\`yaml\n${m[1]}\n\`\`\`\n\n${source.slice(m[0].length)}` : source;
}
