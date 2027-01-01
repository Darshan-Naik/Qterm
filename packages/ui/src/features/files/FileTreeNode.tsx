import { memo, type DragEvent } from "react";
import {
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Copy,
  CopyPlus,
  File,
  FilePlus,
  FolderOpen,
  FolderPlus,
  History,
  Link,
  Pencil,
  Scissors,
  Search,
  Trash2,
  UserRound,
} from "lucide-react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { cn } from "@/lib/utils";
import { StatusMark } from "@/features/git/StatusMark";
import type { DirEntry } from "./types";
import type { FolderGitMark } from "./gitTreeMarks";
import type { TreeAction, TreeDragPhase } from "./treeActionTypes";
import { FileIcon } from "./FileIcon";
import { FolderIcon } from "./FolderIcon";
import { useLineBlameEnabled } from "./fileBlamePref";
import { DROP_DIR_ATTR } from "./fileTreeDnd";
import { parentOf } from "./treeModel";
import { RenameInput } from "./RenameInput";

const INDENT = 12;

export const FileTreeNode = memo(function FileTreeNode({
  entry,
  depth,
  expanded,
  active,
  opened,
  cut,
  dropTarget,
  renaming,
  canPaste,
  gitStatus,
  folderMark,
  onAction,
  onOpenPinned,
  onDrag,
  onRename,
}: {
  entry: DirEntry;
  depth: number;
  expanded: boolean;
  active: boolean;
  opened: boolean;
  cut: boolean;
  dropTarget: boolean;
  renaming: boolean;
  canPaste: boolean;
  gitStatus?: string;
  folderMark?: FolderGitMark;
  onAction: (action: TreeAction, entry: DirEntry) => void;
  onOpenPinned?: (entry: DirEntry) => void;
  onDrag: (phase: TreeDragPhase, entry: DirEntry, e: DragEvent<HTMLElement>) => void;
  onRename: (entry: DirEntry, name: string | null) => void;
}) {
  const isDir = entry.kind === "dir";
  const blameOn = useLineBlameEnabled();
  const act = (action: TreeAction) => () => onAction(action, entry);

  const label = (
    <>
      <span className="flex size-4 shrink-0 items-center justify-center text-muted-foreground">
        {isDir ? <ChevronRight className={cn("size-3.5 transition-transform", expanded && "rotate-90")} /> : null}
      </span>
      {isDir ? <FolderIcon path={entry.path} open={expanded} /> : <FileIcon path={entry.path} />}
    </>
  );

  if (renaming) {
    return (
      <div className="flex w-full items-center gap-1 py-0.5 pr-2" style={{ paddingLeft: 8 + depth * INDENT }}>
        {label}
        <RenameInput
          initialValue={entry.name}
          selectStem={!isDir}
          onCommit={(name) => onRename(entry, name)}
          onCancel={() => onRename(entry, null)}
        />
      </div>
    );
  }

  return (
    <ContextMenu onOpenChange={(open) => open && onAction("select", entry)}>
      <ContextMenuTrigger asChild>
        <div
          role="treeitem"
          aria-expanded={isDir ? expanded : undefined}
          aria-selected={active}
          data-tree-path={entry.path}
          {...{ [DROP_DIR_ATTR]: isDir ? entry.path : parentOf(entry.path) }}
          {...(isDir ? { "data-file-drop-target": "" } : {})}
          draggable
          title={entry.ignored ? `${entry.path} (ignored)` : entry.path}
          className={cn(
            "flex w-full cursor-pointer select-none items-center gap-1 py-0.5 pr-2 text-left text-xs leading-tight",
            "hover:bg-hover",
            opened && "bg-accent/60",
            active && "bg-accent text-accent-foreground",
            dropTarget && "bg-primary/15 ring-1 ring-inset ring-primary/40",
            "[&.file-drop-target-active]:bg-primary/15 [&.file-drop-target-active]:ring-1 [&.file-drop-target-active]:ring-inset [&.file-drop-target-active]:ring-primary/40",
            (entry.ignored || cut) && "opacity-45",
          )}
          style={{ paddingLeft: 8 + depth * INDENT }}
          onClick={(e) => {
            if (e.detail > 1) return;
            if (!isDir && (e.metaKey || e.ctrlKey) && onOpenPinned) {
              onOpenPinned(entry);
              return;
            }
            onAction(isDir ? "toggle" : "open", entry);
          }}
          onDoubleClick={(e) => {
            if (isDir || !onOpenPinned) return;
            e.stopPropagation();
            onOpenPinned(entry);
          }}
          onDragStart={(e) => onDrag("start", entry, e)}
          onDragOver={(e) => onDrag("over", entry, e)}
          onDragLeave={(e) => onDrag("leave", entry, e)}
          onDrop={(e) => onDrag("drop", entry, e)}
        >
          {label}
          <span className="min-w-0 flex-1 truncate">{entry.name}</span>
          {gitStatus ? (
            <StatusMark letter={gitStatus} />
          ) : folderMark ? (
            <span
              className={cn("w-4 shrink-0 text-center font-mono text-micro font-semibold tabular-nums", folderMark.tone)}
              title={`${folderMark.count} changed ${folderMark.count === 1 ? "file" : "files"}`}
              aria-label={`${folderMark.count} changed ${folderMark.count === 1 ? "file" : "files"}`}
            >
              {folderMark.count}
            </span>
          ) : null}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-[12rem]" onCloseAutoFocus={(e) => e.preventDefault()}>
        {isDir ? (
          <ContextMenuItem onSelect={act("toggle")}>
            {expanded ? (
              <ChevronDown className="size-3.5 opacity-70" />
            ) : (
              <ChevronRight className="size-3.5 opacity-70" />
            )}
            {expanded ? "Collapse" : "Expand"}
          </ContextMenuItem>
        ) : (
          <>
            <ContextMenuItem onSelect={act("open")} shortcut="↵">
              <File className="size-3.5 opacity-70" />
              Open
            </ContextMenuItem>
            <ContextMenuItem onSelect={act("findUsages")}>
              <Search className="size-3.5 opacity-70" />
              Find usages
            </ContextMenuItem>
            <ContextMenuItem onSelect={act("toggleBlame")}>
              <UserRound className="size-3.5 opacity-70" />
              {blameOn ? "Hide blame" : "Show blame"}
            </ContextMenuItem>
            <ContextMenuItem onSelect={act("history")}>
              <History className="size-3.5 opacity-70" />
              File history
            </ContextMenuItem>
          </>
        )}
        <ContextMenuItem onSelect={act("reveal")}>
          <FolderOpen className="size-3.5 opacity-70" />
          Reveal in Finder
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={act("newFile")}>
          <FilePlus className="size-3.5 opacity-70" />
          New file
        </ContextMenuItem>
        <ContextMenuItem onSelect={act("newFolder")}>
          <FolderPlus className="size-3.5 opacity-70" />
          New folder
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={act("rename")} shortcut="F2">
          <Pencil className="size-3.5 opacity-70" />
          Rename
        </ContextMenuItem>
        <ContextMenuItem onSelect={act("duplicate")}>
          <CopyPlus className="size-3.5 opacity-70" />
          Duplicate
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={act("cut")} shortcut="⌘X">
          <Scissors className="size-3.5 opacity-70" />
          Cut
        </ContextMenuItem>
        <ContextMenuItem onSelect={act("copy")} shortcut="⌘C">
          <Copy className="size-3.5 opacity-70" />
          Copy
        </ContextMenuItem>
        <ContextMenuItem disabled={!canPaste} onSelect={act("paste")} shortcut="⌘V">
          <ClipboardPaste className="size-3.5 opacity-70" />
          Paste
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onSelect={act("copyPath")} shortcut="⌥⌘C">
          <Link className="size-3.5 opacity-70" />
          Copy path
        </ContextMenuItem>
        <ContextMenuItem onSelect={act("copyRelativePath")} shortcut="⇧⌥⌘C">
          <Link className="size-3.5 opacity-70" />
          Copy relative path
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          tone="danger"
          onSelect={act("delete")}
          shortcut="⌘⌫"
        >
          <Trash2 className="size-3.5 opacity-70" />
          Delete
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
});
