import { Columns2, MessageSquare } from "lucide-react";
import { IconButton } from "@/components/ui/icon-button";
import type { DiffFile } from "@/features/diff";
import { DiffFileHeader } from "@/features/diff/DiffFileHeader";
import { cn } from "@/lib/utils";

export type PRFileThreads = { total: number; open: number; queued: number };

/** A changed file's bar above its diff, with the conversations on it. */
export function PRDiffFileHeader({
  threads,
  onOpenDiff,
  ...header
}: {
  file: DiffFile;
  threads?: PRFileThreads;
  /** Left out while the pull request's commits aren't in this repository. */
  onOpenDiff?: () => void;
  expanded: boolean;
  viewed: boolean;
  onToggleExpanded: (path: string) => void;
  onToggleViewed: (path: string) => void;
}) {
  return (
    <DiffFileHeader
      {...header}
      badges={
        <>
          {threads?.queued ? (
            <span className="shrink-0 rounded-full bg-primary/15 px-1.5 py-px text-micro font-medium text-primary">
              {threads.queued} queued
            </span>
          ) : null}
          {threads ? (
            <span
              className={cn(
                "inline-flex shrink-0 items-center gap-1 text-meta",
                threads.open > 0 ? "text-status-waiting" : "text-muted-foreground"
              )}
              title={threads.open > 0 ? `${threads.open} of ${threads.total} open` : "All resolved"}
            >
              <MessageSquare className="size-3" />
              {threads.open || threads.total}
            </span>
          ) : null}
        </>
      }
      actions={
        <IconButton
          label={onOpenDiff ? "Open diff" : "Fetch this pull request to open its diff"}
          aria-label="Open diff"
          aria-disabled={!onOpenDiff}
          className={cn(!onOpenDiff && "opacity-40")}
          onClick={onOpenDiff}
        >
          <Columns2 />
        </IconButton>
      }
    />
  );
}
