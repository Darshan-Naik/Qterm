/** The lucide icons a file or folder can be drawn with, by name. */
export const FILE_ICON_NAMES = [
  "Binary",
  "Boxes",
  "Braces",
  "Database",
  "File",
  "FileArchive",
  "FileAudio",
  "FileCode",
  "FileCode2",
  "FileCog",
  "FileImage",
  "FileKey",
  "FileLock2",
  "FileSpreadsheet",
  "FileTerminal",
  "FileText",
  "FileType",
  "FileVideo",
  "FlaskConical",
  "Folder",
  "FolderArchive",
  "FolderCheck",
  "FolderCode",
  "FolderDot",
  "FolderGit2",
  "FolderOpen",
  "GitBranch",
  "Hash",
  "Package",
  "Settings",
  "Sparkles",
  "Terminal",
] as const;

export type FileIconName = (typeof FILE_ICON_NAMES)[number];

/** An icon and the text colour it is drawn in. */
export type FileIconRule = readonly [icon: FileIconName, className: string];

const EXTENSIONS: Record<string, FileIconRule> = {
  // TypeScript family
  ts: ["FileCode2", "text-sky-400"],
  tsx: ["FileCode2", "text-sky-300"],
  cts: ["FileCode2", "text-sky-400"],
  mts: ["FileCode2", "text-sky-400"],

  // JavaScript family
  js: ["FileCode2", "text-yellow-400"],
  jsx: ["FileCode2", "text-yellow-300"],
  mjs: ["FileCode2", "text-yellow-400"],
  cjs: ["FileCode2", "text-yellow-400"],

  // Data / config
  json: ["Braces", "text-amber-400"],
  jsonc: ["Braces", "text-amber-400"],
  json5: ["Braces", "text-amber-400"],
  yml: ["FileCog", "text-rose-300"],
  yaml: ["FileCog", "text-rose-300"],
  toml: ["FileCog", "text-orange-300"],
  ini: ["Settings", "text-zinc-400"],
  env: ["FileKey", "text-amber-500"],
  xml: ["FileCode", "text-emerald-300"],

  // Docs
  md: ["FileText", "text-slate-300"],
  mdx: ["FileText", "text-slate-300"],
  txt: ["FileText", "text-zinc-400"],
  rst: ["FileText", "text-slate-300"],
  pdf: ["FileText", "text-rose-400"],

  // Web
  html: ["FileCode2", "text-orange-400"],
  htm: ["FileCode", "text-orange-400"],
  css: ["FileCode2", "text-sky-400"],
  scss: ["FileType", "text-pink-400"],
  sass: ["FileType", "text-pink-400"],
  less: ["FileType", "text-indigo-400"],
  vue: ["FileCode", "text-emerald-400"],
  svelte: ["FileCode", "text-orange-500"],

  // Backend / other languages
  py: ["FileCode2", "text-amber-300"],
  rb: ["FileCode2", "text-rose-400"],
  go: ["FileCode2", "text-cyan-400"],
  rs: ["FileCode2", "text-orange-400"],
  java: ["FileCode2", "text-amber-500"],
  kt: ["FileCode2", "text-violet-400"],
  kts: ["FileCode2", "text-violet-400"],
  swift: ["FileCode2", "text-orange-400"],
  c: ["FileCode2", "text-blue-300"],
  h: ["FileCode2", "text-blue-300"],
  cpp: ["FileCode2", "text-blue-400"],
  cc: ["FileCode2", "text-blue-400"],
  hpp: ["FileCode2", "text-blue-400"],
  cs: ["FileCode2", "text-violet-400"],
  php: ["FileCode2", "text-indigo-400"],
  sol: ["FileCode2", "text-zinc-300"],

  // Shell
  sh: ["FileTerminal", "text-emerald-400"],
  bash: ["FileTerminal", "text-emerald-400"],
  zsh: ["FileTerminal", "text-emerald-400"],
  fish: ["FileTerminal", "text-emerald-400"],
  ps1: ["FileTerminal", "text-blue-400"],

  // Data
  sql: ["Database", "text-sky-400"],
  csv: ["FileSpreadsheet", "text-emerald-400"],
  tsv: ["FileSpreadsheet", "text-emerald-400"],
  xlsx: ["FileSpreadsheet", "text-emerald-500"],

  // Images
  png: ["FileImage", "text-violet-300"],
  jpg: ["FileImage", "text-violet-300"],
  jpeg: ["FileImage", "text-violet-300"],
  gif: ["FileImage", "text-violet-300"],
  webp: ["FileImage", "text-violet-300"],
  avif: ["FileImage", "text-violet-300"],
  ico: ["FileImage", "text-violet-300"],
  bmp: ["FileImage", "text-violet-300"],
  svg: ["FileImage", "text-pink-300"],

  // Media
  mp4: ["FileVideo", "text-rose-400"],
  mov: ["FileVideo", "text-rose-400"],
  webm: ["FileVideo", "text-rose-400"],
  mp3: ["FileAudio", "text-pink-400"],
  wav: ["FileAudio", "text-pink-400"],

  // Archives / binaries
  zip: ["FileArchive", "text-amber-400"],
  tar: ["FileArchive", "text-amber-400"],
  gz: ["FileArchive", "text-amber-400"],
  tgz: ["FileArchive", "text-amber-400"],
  rar: ["FileArchive", "text-amber-400"],
  "7z": ["FileArchive", "text-amber-400"],
  exe: ["Binary", "text-zinc-400"],
  bin: ["Binary", "text-zinc-400"],
  wasm: ["Binary", "text-violet-400"],

  lock: ["FileLock2", "text-zinc-400"],
};

/** Files known by their whole name, in lower case. */
const NAMES: Record<string, FileIconRule> = {
  // Package manifests
  "package.json": ["Package", "text-red-400"],
  "pnpm-workspace.yaml": ["Package", "text-amber-400"],
  "lerna.json": ["Package", "text-red-400"],
  "turbo.json": ["Package", "text-rose-400"],
  "nx.json": ["Package", "text-blue-400"],
  "cargo.toml": ["Package", "text-orange-500"],
  "pyproject.toml": ["Package", "text-blue-400"],
  "go.mod": ["Package", "text-cyan-400"],
  gemfile: ["Package", "text-rose-400"],

  // Lockfiles
  "package-lock.json": ["FileLock2", "text-zinc-400"],
  "pnpm-lock.yaml": ["FileLock2", "text-amber-500"],
  "yarn.lock": ["FileLock2", "text-sky-400"],
  "bun.lockb": ["FileLock2", "text-amber-300"],
  "cargo.lock": ["FileLock2", "text-orange-400"],
  "go.sum": ["FileLock2", "text-cyan-300"],

  // Git
  ".gitignore": ["GitBranch", "text-orange-500"],
  ".gitattributes": ["GitBranch", "text-orange-500"],
  ".gitmodules": ["GitBranch", "text-orange-500"],

  // Docs
  "readme.md": ["FileText", "text-sky-300"],
  license: ["FileText", "text-amber-300"],
  "license.md": ["FileText", "text-amber-300"],
  "changelog.md": ["FileText", "text-slate-300"],
  "contributing.md": ["FileText", "text-slate-300"],

  // CI / tooling
  dockerfile: ["Boxes", "text-sky-400"],
  "docker-compose.yml": ["Boxes", "text-sky-400"],
  "docker-compose.yaml": ["Boxes", "text-sky-400"],
  makefile: ["Terminal", "text-emerald-400"],
  ".editorconfig": ["Settings", "text-zinc-400"],
  ".npmrc": ["Settings", "text-red-400"],
  ".nvmrc": ["Hash", "text-emerald-400"],
  ".prettierrc": ["Settings", "text-pink-400"],
  ".prettierignore": ["Settings", "text-pink-400"],
  ".eslintrc": ["Settings", "text-violet-400"],
  ".eslintrc.js": ["Settings", "text-violet-400"],
  ".eslintrc.cjs": ["Settings", "text-violet-400"],
  ".eslintrc.json": ["Settings", "text-violet-400"],
  ".eslintignore": ["Settings", "text-violet-400"],
  "tsconfig.json": ["Settings", "text-sky-400"],
  "vite.config.ts": ["Settings", "text-violet-400"],
  "vite.config.js": ["Settings", "text-violet-400"],
  "tailwind.config.ts": ["Settings", "text-sky-400"],
  "tailwind.config.js": ["Settings", "text-sky-400"],
  "postcss.config.js": ["Settings", "text-red-300"],
};

const FOLDERS: Record<string, FileIconRule> = {
  ".git": ["FolderGit2", "text-orange-500"],
  ".github": ["FolderGit2", "text-zinc-400"],
  ".vscode": ["FolderDot", "text-blue-400"],
  ".idea": ["FolderDot", "text-pink-400"],
  ".claude": ["FolderDot", "text-amber-400"],
  ".husky": ["FolderDot", "text-emerald-400"],
  node_modules: ["Boxes", "text-zinc-500"],
  src: ["FolderCode", "text-sky-400"],
  app: ["FolderCode", "text-sky-400"],
  lib: ["FolderCode", "text-violet-400"],
  components: ["FolderCode", "text-emerald-400"],
  hooks: ["FolderCode", "text-rose-400"],
  pages: ["FolderCode", "text-amber-400"],
  styles: ["FolderCode", "text-pink-400"],
  public: ["FolderOpen", "text-emerald-400"],
  assets: ["FolderOpen", "text-violet-400"],
  images: ["FolderOpen", "text-violet-400"],
  test: ["FolderCheck", "text-yellow-500"],
  tests: ["FolderCheck", "text-yellow-500"],
  __tests__: ["FolderCheck", "text-yellow-500"],
  e2e: ["FolderCheck", "text-yellow-400"],
  dist: ["FolderArchive", "text-zinc-500"],
  build: ["FolderArchive", "text-zinc-500"],
  out: ["FolderArchive", "text-zinc-500"],
  coverage: ["FolderArchive", "text-emerald-500"],
  release: ["FolderArchive", "text-zinc-500"],
  docs: ["FolderOpen", "text-slate-300"],
  scripts: ["FolderCode", "text-emerald-400"],
  config: ["FolderDot", "text-zinc-400"],
};

const PLAIN: FileIconRule = ["File", "text-muted-foreground"];
const TEST: FileIconRule = ["FlaskConical", "text-emerald-400"];
const E2E: FileIconRule = ["FlaskConical", "text-yellow-400"];
const BENCH: FileIconRule = ["FlaskConical", "text-orange-400"];
const STORY: FileIconRule = ["Sparkles", "text-fuchsia-400"];

/** Files named by what they are for, whatever their language. */
const PATTERNS: readonly [RegExp, FileIconRule][] = [
  [/^\.env/, ["FileKey", "text-amber-500"]],
  [/^dockerfile\.|\.dockerfile$/, ["Boxes", "text-sky-400"]],
  [/^tsconfig\..+\.json$/, ["Settings", "text-sky-400"]],
  [/\.stor(y|ies)\.[cm]?[jt]sx?$/, STORY],
  [/\.(cy|e2e|e2e[.-]spec)\.[cm]?[jt]sx?$/, E2E],
  [/\.bench\.[cm]?[jt]sx?$/, BENCH],
  [/\.(test|spec)\.[cm]?[jt]sx?$/, TEST],
  [/_test\.(go|py)$|^test_.+\.py$/, TEST],
  [/\.d\.[cm]?ts$/, ["FileCode2", "text-sky-500"]],
];

const lookup = (map: Record<string, FileIconRule>, key: string): FileIconRule | undefined =>
  Object.hasOwn(map, key) ? map[key] : undefined;

function lowerName(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1).toLowerCase();
}

/** A known name wins over what the file is for, and that over its extension. */
export function fileIconRule(path: string): FileIconRule {
  const name = lowerName(path);
  const named = lookup(NAMES, name) ?? PATTERNS.find(([re]) => re.test(name))?.[1];
  if (named) return named;
  const dot = name.lastIndexOf(".");
  return (dot === -1 ? undefined : lookup(EXTENSIONS, name.slice(dot + 1))) ?? PLAIN;
}

/** Folders with a role of their own look the same open and shut; the rest open. */
export function folderIconRule(path: string, open: boolean): FileIconRule {
  return lookup(FOLDERS, lowerName(path)) ?? [open ? "FolderOpen" : "Folder", "text-amber-400/80"];
}
