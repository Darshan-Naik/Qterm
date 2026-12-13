import {
  Braces,
  File,
  FileCode2,
  FileCog,
  FileImage,
  FileText,
  Folder,
  FolderOpen,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export type FileIconDef = {
  Icon: LucideIcon;
  className: string;
};

const EXT: Record<string, FileIconDef> = {
  ts: { Icon: FileCode2, className: "text-sky-400" },
  tsx: { Icon: FileCode2, className: "text-sky-300" },
  js: { Icon: FileCode2, className: "text-yellow-400" },
  jsx: { Icon: FileCode2, className: "text-yellow-300" },
  go: { Icon: FileCode2, className: "text-cyan-400" },
  py: { Icon: FileCode2, className: "text-amber-300" },
  rs: { Icon: FileCode2, className: "text-orange-400" },
  json: { Icon: Braces, className: "text-amber-400" },
  yml: { Icon: FileCog, className: "text-rose-300" },
  yaml: { Icon: FileCog, className: "text-rose-300" },
  toml: { Icon: FileCog, className: "text-orange-300" },
  md: { Icon: FileText, className: "text-slate-300" },
  mdx: { Icon: FileText, className: "text-slate-300" },
  png: { Icon: FileImage, className: "text-violet-300" },
  jpg: { Icon: FileImage, className: "text-violet-300" },
  jpeg: { Icon: FileImage, className: "text-violet-300" },
  gif: { Icon: FileImage, className: "text-violet-300" },
  webp: { Icon: FileImage, className: "text-violet-300" },
  svg: { Icon: FileImage, className: "text-pink-300" },
  css: { Icon: FileCode2, className: "text-sky-400" },
  html: { Icon: FileCode2, className: "text-orange-400" },
};

function extensionOf(path: string): string {
  const base = path.split("/").pop() || path;
  const dot = base.lastIndexOf(".");
  return dot === -1 ? "" : base.slice(dot + 1).toLowerCase();
}

export function getFileIcon(path: string): FileIconDef {
  return EXT[extensionOf(path)] ?? { Icon: File, className: "text-muted-foreground" };
}

export function getFolderIcon(open: boolean): FileIconDef {
  return {
    Icon: open ? FolderOpen : Folder,
    className: "text-amber-400/80",
  };
}
