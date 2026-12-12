/** An image or PDF going with the message, read into base64. */
export type ComposerAttachment = {
  id: string;
  name: string;
  mediaType: string;
  /** base64, without the data: prefix. */
  data: string;
};

export const PDF_TYPE = "application/pdf";
export const IMAGE_TYPES: readonly string[] = ["image/png", "image/jpeg", "image/gif", "image/webp"];
/** Past these the agents refuse the attachment outright. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_PDF_BYTES = 20 * 1024 * 1024;
export const MAX_ATTACHMENTS = 6;

const EXT_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  pdf: PDF_TYPE,
};

/** The media type an attachment goes as, or "" for a file that goes as its path. */
export function attachableType(name: string, type = ""): string {
  if (type === PDF_TYPE || IMAGE_TYPES.includes(type)) return type;
  const ext = name.slice(name.lastIndexOf(".") + 1).toLowerCase();
  return EXT_TYPES[ext] ?? "";
}

export const isPdf = (a: { mediaType: string }) => a.mediaType === PDF_TYPE;

export function tooLarge(mediaType: string, size: number): boolean {
  return size > (mediaType === PDF_TYPE ? MAX_PDF_BYTES : MAX_IMAGE_BYTES);
}

/**
 * Splits picked, pasted or dropped files: what goes as an attachment (up to
 * the room left), what goes as a path, and the short messages for the rest.
 */
export function sortFiles<T extends { name: string; type?: string; size?: number }>(
  files: readonly T[],
  room: number
): { attach: { file: T; mediaType: string }[]; paths: T[]; errors: string[] } {
  const attach: { file: T; mediaType: string }[] = [];
  const paths: T[] = [];
  const errors: string[] = [];
  let full = false;
  for (const file of files) {
    const mediaType = attachableType(file.name, file.type);
    if (!mediaType) {
      paths.push(file);
    } else if (file.size != null && tooLarge(mediaType, file.size)) {
      errors.push(`${file.name || "That file"} is too large. Images up to 5 MB, PDFs up to 20 MB.`);
    } else if (attach.length < room) {
      attach.push({ file, mediaType });
    } else {
      full = true;
    }
  }
  if (full) errors.push(`Up to ${MAX_ATTACHMENTS} attachments per message`);
  return { attach, paths, errors };
}

/** A file's path as the agent should see it: relative inside the project. */
export function mentionPath(path: string, projectRoot: string): string {
  const root = projectRoot.replace(/\/+$/, "");
  const rel = root && path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path;
  return `@${/\s/.test(rel) ? `"${rel}"` : rel}`;
}

/** Appends text to the draft with one space between. */
export function appendText(draft: string, text: string): string {
  if (!text) return draft;
  return `${draft}${draft && !/\s$/.test(draft) ? " " : ""}${text} `;
}
