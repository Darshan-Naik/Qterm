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
  m4v: "video",
  mov: "video",
  webm: "video",
  ogv: "video",
  mp3: "audio",
  wav: "audio",
  ogg: "audio",
  oga: "audio",
  opus: "audio",
  m4a: "audio",
  aac: "audio",
  flac: "audio",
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

const MARKDOWN_EXTENSIONS = new Set(["md", "markdown", "mdx", "mdown", "mkd"]);

export function previewKindOf(path: string): PreviewKind | null {
  const ext = extensionOf(path);
  if (MARKDOWN_EXTENSIONS.has(ext)) return "markdown";
  if (ext === "csv" || ext === "tsv") return "table";
  if (ext === "svg") return "svg";
  return null;
}

// Editor language by extension. TypeScript and JavaScript take their JSX
// forms too: the editor has one id for both.
const LANGUAGES: Record<string, string> = {
  ts: "typescript",
  tsx: "typescript",
  mts: "typescript",
  cts: "typescript",
  js: "javascript",
  jsx: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  json: "json",
  jsonc: "json",
  json5: "json",
  webmanifest: "json",
  md: "markdown",
  markdown: "markdown",
  mdx: "markdown",
  mdown: "markdown",
  mkd: "markdown",
  html: "html",
  htm: "html",
  vue: "html",
  svelte: "html",
  css: "css",
  scss: "scss",
  less: "less",
  svg: "xml",
  xml: "xml",
  plist: "xml",
  yml: "yaml",
  yaml: "yaml",
  toml: "ini",
  ini: "ini",
  conf: "ini",
  properties: "ini",
  env: "ini",
  sh: "shell",
  bash: "shell",
  zsh: "shell",
  py: "python",
  rb: "ruby",
  go: "go",
  rs: "rust",
  java: "java",
  kt: "kotlin",
  kts: "kotlin",
  swift: "swift",
  c: "c",
  h: "c",
  cpp: "cpp",
  cc: "cpp",
  cxx: "cpp",
  hpp: "cpp",
  m: "objective-c",
  mm: "objective-c",
  cs: "csharp",
  php: "php",
  lua: "lua",
  dart: "dart",
  scala: "scala",
  ex: "elixir",
  exs: "elixir",
  r: "r",
  sql: "sql",
  graphql: "graphql",
  gql: "graphql",
  proto: "protobuf",
  tf: "hcl",
  hcl: "hcl",
  ps1: "powershell",
  bat: "bat",
};

// Files known by their name.
const LANGUAGES_BY_NAME: Record<string, string> = {
  dockerfile: "dockerfile",
  makefile: "shell",
  gemfile: "ruby",
  rakefile: "ruby",
  ".gitignore": "ini",
  ".gitattributes": "ini",
  ".gitconfig": "ini",
  ".editorconfig": "ini",
  ".npmrc": "ini",
  ".env": "ini",
  ".zshrc": "shell",
  ".bashrc": "shell",
  ".zprofile": "shell",
  ".bash_profile": "shell",
};

export function languageOf(path: string): string {
  const base = (path.split("/").pop() || path).toLowerCase();
  const named = LANGUAGES_BY_NAME[base] ?? LANGUAGES[extensionOf(path)];
  if (named) return named;
  // Dockerfile.dev, .env.local
  if (base.startsWith("dockerfile.")) return "dockerfile";
  if (base.startsWith(".env.")) return "ini";
  return "plaintext";
}
