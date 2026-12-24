import { useMemo, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowLeft, ChevronLeft, ChevronRight, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { diffSignature } from "@/features/diff/diffSignature";
import { useViewedFiles } from "@/features/diff/useViewedFiles";
import { ViewedButton } from "@/features/diff/ViewedButton";
import { cn } from "@/lib/utils";
import { PRFileDiff } from "./PRFileDiff";
import { usePullRequestDiff } from "./queries";
import { usePRThreadQueue } from "./threadQueue";
import type { PRAct, PullRequestDetail } from "./types";

const PR_FILE_ROW_HEIGHT = 30;

/** The changed files; one opens as its diff with threads in place. */
export function PRFiles({
  path,
  pr,
  act,
  selected,
  onSelect,
}: {
  path: string;
  pr: PullRequestDetail;
  act: PRAct;
  selected: string | null;
  onSelect: (file: string | null) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const { queuedIds } = usePRThreadQueue();
  // A tick is for the diff that was looked at, as in the changes review.
  const { files: diffs } = usePullRequestDiff(path, pr.number, pr.headOid);
  const { viewed, setFileViewed } = useViewedFiles(`qterm.prViewed.${pr.url}`);
  const isViewed = (file: string) => {
    const diff = diffs?.get(file);
    return !!diff && viewed[file] === diffSignature(diff);
  };
  const toggleViewed = (file: string) => {
    const diff = diffs?.get(file);
    if (diff) setFileViewed(file, isViewed(file) ? null : diffSignature(diff));
  };

  const threadCounts = useMemo(() => {
    const map = new Map<string, { total: number; open: number; queued: number }>();
    for (const t of pr.threads) {
      const cur = map.get(t.path) ?? { total: 0, open: 0, queued: 0 };
      cur.total++;
      if (!t.resolved) cur.open++;
      if (queuedIds.has(t.id)) cur.queued++;
      map.set(t.path, cur);
    }
    return map;
  }, [pr.threads, queuedIds]);

  const virtualizer = useVirtualizer({
    count: selected ? 0 : pr.files.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => PR_FILE_ROW_HEIGHT,
    overscan: 20,
  });

  const index = selected ? pr.files.findIndex((f) => f.path === selected) : -1;
  const step = (delta: number) => {
    const next = pr.files[index + delta];
    if (next) onSelect(next.path);
  };

  if (selected) {
    const counts = threadCounts.get(selected);
    const open = counts?.open ?? 0;
    const queued = counts?.queued ?? 0;
    return (
      <div
        className="flex min-h-0 flex-1 flex-col gap-2"
        onKeyDown={(e) => {
          if ((e.target as HTMLElement).closest("textarea,input")) return;
          if (e.key === "[") step(-1);
          if (e.key === "]") step(1);
        }}
      >
        <div className="flex shrink-0 items-center gap-1 -mx-4 -mt-3 border-b border-border/60 bg-background px-3 py-1.5">
          <WithTooltip label="All files">
            <Button size="icon" variant="ghost" className="size-7" aria-label="All files" onClick={() => onSelect(null)}>
              <ArrowLeft className="size-3.5" />
            </Button>
          </WithTooltip>
          <span className="min-w-0 flex-1 truncate font-mono text-[11.5px]" title={selected}>
            {selected}
          </span>
          {queued > 0 ? (
            <span className="shrink-0 rounded-full bg-primary/15 px-1.5 py-px text-[10px] font-medium text-primary">
              {queued} queued
            </span>
          ) : null}
          {open > 0 ? (
            <span className="inline-flex shrink-0 items-center gap-1 text-[10.5px] text-status-waiting">
              <MessageSquare className="size-3" />
              {open}
            </span>
          ) : null}
          <ViewedButton viewed={isViewed(selected)} onToggle={() => toggleViewed(selected)} />
          <span className="shrink-0 text-[10.5px] tabular-nums text-muted-foreground">
            {index + 1}/{pr.files.length}
          </span>
          <WithTooltip label="Previous file ([)">
            <Button size="icon" variant="ghost" className="size-7" aria-label="Previous file" disabled={index <= 0} onClick={() => step(-1)}>
              <ChevronLeft className="size-3.5" />
            </Button>
          </WithTooltip>
          <WithTooltip label="Next file (])">
            <Button
              size="icon"
              variant="ghost"
              className="size-7"
              aria-label="Next file"
              disabled={index < 0 || index >= pr.files.length - 1}
              onClick={() => step(1)}
            >
              <ChevronRight className="size-3.5" />
            </Button>
          </WithTooltip>
        </div>
        <PRFileDiff path={path} pr={pr} filePath={selected} act={act} />
      </div>
    );
  }

  if (pr.files.length === 0) {
    return <p className="py-8 text-center text-xs text-muted-foreground">No files changed.</p>;
  }

  const viewedCount = pr.files.filter((f) => isViewed(f.path)).length;

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {viewedCount > 0 ? (
        <p className="shrink-0 px-2 pb-1 text-[11px] text-muted-foreground">
          {viewedCount} of {pr.files.length} viewed
        </p>
      ) : null}
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
        <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((vItem) => {
            const f = pr.files[vItem.index];
            if (!f) return null;
            const counts = threadCounts.get(f.path);
            const total = counts?.total ?? 0;
            const open = counts?.open ?? 0;
            const queued = counts?.queued ?? 0;
            return (
              <div
                key={f.path}
                className="absolute left-0 top-0 flex w-full items-center gap-1"
                style={{ transform: `translateY(${vItem.start}px)`, height: PR_FILE_ROW_HEIGHT }}
              >
                <button
                  type="button"
                  onClick={() => onSelect(f.path)}
                  className="flex h-full min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-md px-2 text-left text-[12px] hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                >
                  <span className={cn("min-w-0 flex-1 truncate font-mono", isViewed(f.path) && "text-muted-foreground")} title={f.path}>
                    {f.path}
                  </span>
                  {queued > 0 ? (
                    <span className="rounded-full bg-primary/15 px-1.5 py-px text-[10px] font-medium text-primary">
                      {queued} queued
                    </span>
                  ) : null}
                  {total > 0 ? (
                    <span
                      className={
                        open > 0
                          ? "inline-flex items-center gap-1 text-[10.5px] text-status-waiting"
                          : "inline-flex items-center gap-1 text-[10.5px] text-muted-foreground"
                      }
                    >
                      <MessageSquare className="size-3" />
                      {open || total}
                    </span>
                  ) : null}
                  <span className="tabular-nums text-status-success">+{f.additions}</span>
                  <span className="tabular-nums text-status-error">−{f.deletions}</span>
                </button>
                <ViewedButton viewed={isViewed(f.path)} onToggle={() => toggleViewed(f.path)} />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
