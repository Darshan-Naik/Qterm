/** What `![…](href)` in a reply stands for. */
export type ChatEmbed =
  /** Shown as it is: an image on the web. */
  | { from: "web"; kind: "image"; url: string }
  /** Shown from disk, once the path is known to be a file. */
  | { from: "disk"; kind: "image" | "video" | "audio"; path: string }
  /** Not something a reply can show: a link to it. */
  | { from: "web" | "disk"; kind: "link"; url: string };

type MediaKind = "image" | "video" | "audio";

/** Go serves the same list (localmedia.types); anything else is never fetched. */
const KIND_BY_EXTENSION: Record<string, MediaKind> = {
  png: "image", jpg: "image", jpeg: "image", gif: "image", webp: "image", avif: "image", bmp: "image", ico: "image", svg: "image",
  mp4: "video", m4v: "video", mov: "video", webm: "video", ogv: "video",
  mp3: "audio", wav: "audio", ogg: "audio", oga: "audio", opus: "audio", m4a: "audio", aac: "audio", flac: "audio",
};

export function mediaKindOf(path: string): MediaKind | null {
  const ext = /\.([a-z0-9]+)$/i.exec(path)?.[1].toLowerCase();
  return (ext && KIND_BY_EXTENSION[ext]) || null;
}

function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    // Shown as written: a name with a bare % in it.
    return text;
  }
}

export function embedOf(href: string): ChatEmbed {
  if (/^https?:/i.test(href)) {
    const kind = mediaKindOf(href.replace(/[?#].*$/, ""));
    // Without an extension it is still an image as far as markdown goes.
    return kind === "video" || kind === "audio"
      ? { from: "web", kind: "link", url: href }
      : { from: "web", kind: "image", url: href };
  }
  const path = decoded(href.replace(/^file:\/\//i, ""));
  const kind = mediaKindOf(path);
  return kind ? { from: "disk", kind, path } : { from: "disk", kind: "link", url: href };
}

export const embedTarget = (embed: ChatEmbed): string => ("path" in embed ? embed.path : embed.url);
