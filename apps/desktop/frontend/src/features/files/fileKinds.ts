export type MediaKind = "image" | "video" | "audio" | "pdf";

const MEDIA_EXTENSIONS: Record<string, MediaKind> = {
  png: "image",
  jpg: "image",
  jpeg: "image",
  gif: "image",
  webp: "image",
  avif: "image",
  bmp: "image",
  ico: "image",
  pdf: "pdf",
  mp4: "video",
  webm: "video",
  mov: "video",
  mp3: "audio",
  wav: "audio",
  ogg: "audio",
  m4a: "audio",
};

export type PreviewKind = "markdown" | "table" | "svg";

function extensionOf(path: string): string {
  const base = path.split("/").pop() || path;
  const dot = base.lastIndexOf(".");
  return dot === -1 ? "" : base.slice(dot + 1).toLowerCase();
}

export function mediaKindOf(path: string): MediaKind | null {
  return MEDIA_EXTENSIONS[extensionOf(path)] ?? null;
}

export function previewKindOf(path: string): PreviewKind | null {
  const ext = extensionOf(path);
  if (ext === "md" || ext === "mdx" || ext === "markdown") return "markdown";
  if (ext === "csv" || ext === "tsv") return "table";
  if (ext === "svg") return "svg";
  return null;
}

export function languageOf(path: string): string {
  const ext = extensionOf(path);
  switch (ext) {
    case "ts":
      return "typescript";
    case "tsx":
      return "typescript";
    case "js":
    case "mjs":
    case "cjs":
      return "javascript";
    case "jsx":
      return "javascript";
    case "go":
      return "go";
    case "py":
      return "python";
    case "rs":
      return "rust";
    case "java":
      return "java";
    case "json":
      return "json";
    case "md":
    case "mdx":
      return "markdown";
    case "css":
      return "css";
    case "html":
    case "htm":
      return "html";
    case "svg":
    case "xml":
      return "xml";
    case "yml":
    case "yaml":
      return "yaml";
    case "toml":
      return "toml";
    case "sh":
    case "bash":
    case "zsh":
      return "shell";
    default:
      return "plaintext";
  }
}
