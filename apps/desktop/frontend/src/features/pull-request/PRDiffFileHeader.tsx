import { ChevronRight, MessageSquare } from "lucide-react";
import type { DiffFile } from "@/features/diff";
import { ViewedButton } from "@/features/diff/ViewedButton";
import { cn } from "@/lib/utils";

const STATUS_TAG: Partial<Record<DiffFile["status"], string>> = {
  added: "Added",
  deleted: "Deleted",
  renamed: "Renamed",
};

export type PRFileThreads = { total: number; open: number; queued: number };

/** A changed file's bar above its diff: fold, name, conversations, counts, viewed. */
export function PRDiffFileHeader({
  file,
  threads,
  expanded,
  viewed,
  onToggleExpanded,
  onToggleViewed,
}: {
  file: DiffFile;
  threads?: PRFileThreads;
  expanded: boolean;
  viewed: boolean;
  onToggleExpanded: (path: string) => void;
  onToggleViewed: (path: string) => void;
}) {
  const slash = file.path.lastIndexOf("/");
  const dir = slash >= 0 ? file.path.slice(0, slash) : "";
  return (
    <div className="flex h-[34px] items-center gap-1.5 border-b border-border/60 bg-background px-2">
      <button
        type="button"
        aria-expanded={expanded}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left"
        onClick={() => onToggleExpanded(file.path)}
      >
        <ChevronRight
          className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", expanded && "rotate-90")}
        />
        <span
          className="min-w-0 truncate text-[12px]"
          title={file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
        >
          <span className={cn("font-medium", viewed && "text-muted-foreground")}>{file.path.slice(slash + 1)}</span>
          {file.oldPath ? (
            <span className="text-muted-foreground"> from {file.oldPath}</span>
          ) : dir ? (
            <span className="text-muted-foreground"> {dir}</span>
          ) : null}
        </span>
        {STATUS_TAG[file.status] ? (
          <span className="shrink-0 text-[10px] text-muted-foreground">{STATUS_TAG[file.status]}</span>
        ) : null}
      </button>
      {threads?.queued ? (
        <span className="shrink-0 rounded-full bg-primary/15 px-1.5 py-px text-[10px] font-medium text-primary">
          {threads.queued} queued
        </span>
      ) : null}
      {threads ? (
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1 text-[10.5px]",
            threads.open > 0 ? "text-status-waiting" : "text-muted-foreground"
          )}
          title={threads.open > 0 ? `${threads.open} of ${threads.total} open` : "All resolved"}
        >
          <MessageSquare className="size-3" />
          {threads.open || threads.total}
        </span>
      ) : null}
      {file.additions > 0 ? (
        <span className="shrink-0 text-[11px] tabular-nums text-emerald-500">+{file.additions}</span>
      ) : null}
      {file.deletions > 0 ? (
        <span className="shrink-0 text-[11px] tabular-nums text-rose-500">−{file.deletions}</span>
      ) : null}
      <ViewedButton viewed={viewed} onToggle={() => onToggleViewed(file.path)} />
    </div>
  );
}
