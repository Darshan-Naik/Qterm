import { MessageSquare } from "lucide-react";
import type { DiffFile } from "@/features/diff";
import { DiffFileHeader } from "@/features/diff/DiffFileHeader";
import { cn } from "@/lib/utils";

export type PRFileThreads = { total: number; open: number; queued: number };

/** A changed file's bar above its diff, with the conversations on it. */
export function PRDiffFileHeader({
  threads,
  ...header
}: {
  file: DiffFile;
  threads?: PRFileThreads;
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
    />
  );
}
