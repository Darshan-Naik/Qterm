import {
  Binary,
  Boxes,
  Braces,
  Database,
  File,
  FileArchive,
  FileAudio,
  FileCode,
  FileCode2,
  FileCog,
  FileImage,
  FileKey,
  FileLock2,
  FileSpreadsheet,
  FileTerminal,
  FileText,
  FileType,
  FileVideo,
  FlaskConical,
  Folder,
  FolderArchive,
  FolderCheck,
  FolderCode,
  FolderDot,
  FolderGit2,
  FolderOpen,
  GitBranch,
  Hash,
  Package,
  Settings,
  Sparkles,
  Terminal,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { fileIconRule, folderIconRule, type FileIconName, type FileIconRule } from "./fileIconRules";

export type FileIconDef = {
  Icon: LucideIcon;
  className: string;
};

const ICONS: Record<FileIconName, LucideIcon> = {
  Binary,
  Boxes,
  Braces,
  Database,
  File,
  FileArchive,
  FileAudio,
  FileCode,
  FileCode2,
  FileCog,
  FileImage,
  FileKey,
  FileLock2,
  FileSpreadsheet,
  FileTerminal,
  FileText,
  FileType,
  FileVideo,
  FlaskConical,
  Folder,
  FolderArchive,
  FolderCheck,
  FolderCode,
  FolderDot,
  FolderGit2,
  FolderOpen,
  GitBranch,
  Hash,
  Package,
  Settings,
  Sparkles,
  Terminal,
};

const toDef = ([icon, className]: FileIconRule): FileIconDef => ({ Icon: ICONS[icon], className });

export function getFileIcon(path: string): FileIconDef {
  return toDef(fileIconRule(path));
}

export function getFolderIcon(open: boolean, path = ""): FileIconDef {
  return toDef(folderIconRule(path, open));
}
