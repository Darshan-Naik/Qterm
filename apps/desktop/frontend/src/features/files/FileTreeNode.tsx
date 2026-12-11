import { ChevronRight } from "lucide-react";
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
}: {
  entry: DirEntry;
  depth: number;
  expanded: boolean;
  selected: boolean;
  onToggle: () => void;
  onSelect: () => void;
}) {
  const isDir = entry.kind === "dir";
  const { Icon, className: iconClass } = isDir
    ? getFolderIcon(expanded)
    : getFileIcon(entry.path);

  return (
    <button
      type="button"
      data-tree-path={entry.path}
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
      onDoubleClick={() => {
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
  );
}
