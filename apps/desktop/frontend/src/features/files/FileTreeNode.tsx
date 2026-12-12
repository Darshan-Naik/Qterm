import { ChevronRight, FolderOpen, Trash2 } from "lucide-react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { cn } from "@/lib/utils";
import type { DirEntry } from "./types";
import { getFileIcon, getFolderIcon } from "./fileIcons";

export function FileTreeNode({
  entry,
  depth,
  expanded,
  selected,
  onToggle,
  onSelect,
  onReveal,
  onDelete,
}: {
  entry: DirEntry;
  depth: number;
  expanded: boolean;
  selected: boolean;
  onToggle: () => void;
  onSelect: () => void;
  onReveal?: () => void;
  onDelete?: () => void;
}) {
  const isDir = entry.kind === "dir";
  const { Icon, className: iconClass } = isDir
    ? getFolderIcon(expanded)
    : getFileIcon(entry.path);

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <button
          type="button"
          data-tree-path={entry.path}
          title={entry.path}
          className={cn(
            "flex w-full items-center gap-1 py-0.5 pr-2 text-left text-[12px] leading-tight",
            "hover:bg-sidebar-accent/50",
            selected && "bg-sidebar-accent/70 text-sidebar-foreground",
            entry.ignored && "opacity-45"
          )}
          style={{ paddingLeft: 8 + depth * 12 }}
          onClick={() => {
            if (isDir) onToggle();
            else onSelect();
          }}
        >
          <span className="flex size-4 shrink-0 items-center justify-center text-muted-foreground">
            {isDir ? (
              <ChevronRight
                className={cn("size-3.5 transition-transform", expanded && "rotate-90")}
              />
            ) : (
              <span className="size-3.5" />
            )}
          </span>
          <Icon className={cn("size-3.5 shrink-0", iconClass)} />
          <span className="min-w-0 truncate">{entry.name}</span>
        </button>
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-[11rem]">
        {!isDir ? (
          <ContextMenuItem onClick={onSelect}>Open</ContextMenuItem>
        ) : (
          <ContextMenuItem onClick={onToggle}>{expanded ? "Collapse" : "Expand"}</ContextMenuItem>
        )}
        {onReveal ? (
          <ContextMenuItem onClick={onReveal}>
            <FolderOpen className="size-3.5 opacity-70" />
            Reveal in Finder
          </ContextMenuItem>
        ) : null}
        {onDelete ? (
          <>
            <ContextMenuSeparator />
            <ContextMenuItem
              className="text-destructive focus:bg-destructive/10 focus:text-destructive"
              onClick={onDelete}
            >
              <Trash2 className="size-3.5 opacity-70" />
              Delete
            </ContextMenuItem>
          </>
        ) : null}
      </ContextMenuContent>
    </ContextMenu>
  );
}
