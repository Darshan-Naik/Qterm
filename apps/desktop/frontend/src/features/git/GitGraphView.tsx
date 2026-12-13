import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowLeft, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { GRAPH_PAGE, useGitGraph } from "@/queries";
import { GitCommitFiles } from "./GitCommitFiles";
import { GitGraphRow } from "./GitGraphRow";
import { buildGraphRows } from "./graphLayout";
import type { GitGraphCommit } from "./types";

const GRAPH_ROW_ESTIMATE = 28;

function asCommits(raw: unknown): GitGraphCommit[] {
  const g = (raw || {}) as { commits?: unknown };
  if (!Array.isArray(g.commits)) return [];
  return g.commits.map((item) => {
    const c = (item || {}) as Record<string, unknown>;
    return {
      hash: String(c.hash || ""),
      shortHash: String(c.shortHash || ""),
      author: String(c.author || ""),
      email: String(c.email || ""),
      ts: Number(c.ts) || 0,
      subject: String(c.subject || ""),
      parents: Array.isArray(c.parents) ? c.parents.map(String) : [],
      refs: Array.isArray(c.refs)
        ? c.refs.map((r) => {
            const ref = (r || {}) as Record<string, unknown>;
            return { name: String(ref.name || ""), kind: String(ref.kind || "other") };
          })
        : [],
    };
  });
}

export function GitGraphView({
  projectId,
  path,
  refreshKey,
  onBack,
}: {
  projectId: string;
  path: string;
  /** Changes when the repo may have moved (branch, ahead/behind), to refetch. */
  refreshKey: string;
  onBack: () => void;
}) {
  const [limit, setLimit] = useState(GRAPH_PAGE);
  const [openHash, setOpenHash] = useState<string | null>(null);
  const [selected, setSelected] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const q = useGitGraph(path, limit, true);
  const { refetch } = q;

  const commits = useMemo(() => asCommits(q.data), [q.data]);
  const rows = useMemo(() => buildGraphRows(commits), [commits]);
  const head = q.data?.head || "";
  const headUnpushed = !!q.data?.headUnpushed;
  const hasMore = !!q.data?.hasMore;
  const loadingMore = q.isFetching && commits.length > 0 && commits.length < limit && hasMore;

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => listRef.current,
    estimateSize: (index) => (rows[index]?.commit.hash === openHash ? 180 : GRAPH_ROW_ESTIMATE),
    overscan: 20,
  });

  // Repo moved (commit, checkout, pull, agent in a terminal), or window
  // refocused: refetch behind what's shown.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    void refetch();
  }, [refreshKey, refetch]);

  useEffect(() => {
    const onFocus = () => void refetch();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [refetch]);

  const loadMore = useCallback(() => {
    if (!hasMore || q.isFetching) return;
    setLimit((n) => n + GRAPH_PAGE);
  }, [hasMore, q.isFetching]);

  useEffect(() => {
    if (limit > GRAPH_PAGE) void refetch();
  }, [limit, refetch]);

  const virtualItems = virtualizer.getVirtualItems();
  const lastVirtualIdx = virtualItems[virtualItems.length - 1]?.index ?? -1;
  useEffect(() => {
    if (hasMore && !q.isFetching && lastVirtualIdx >= rows.length - 10 && rows.length > 0) {
      loadMore();
    }
  }, [hasMore, q.isFetching, lastVirtualIdx, rows.length, loadMore]);

  const toggle = useCallback(
    (hash: string) => {
      setOpenHash((cur) => (cur === hash ? null : hash));
      const idx = rows.findIndex((r) => r.commit.hash === hash);
      if (idx >= 0) setSelected(idx);
    },
    [rows]
  );

  const move = (delta: number) => {
    if (rows.length === 0) return;
    const next = Math.max(0, Math.min(rows.length - 1, selected + delta));
    setSelected(next);
    virtualizer.scrollToIndex(next, { align: "auto" });
    if (next === rows.length - 1) loadMore();
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-sidebar">
      <div className="flex shrink-0 items-center gap-1 border-b border-sidebar-border/80 px-2 py-1.5">
        <WithTooltip label="Back (Esc)">
          <Button type="button" size="icon" variant="ghost" className="size-7" aria-label="Back" onClick={onBack}>
            <ArrowLeft className="size-3.5" />
          </Button>
        </WithTooltip>
        <span className="flex-1 text-[13px] font-medium">History</span>
        <WithTooltip label="Refresh">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-7 text-muted-foreground"
            aria-label="Refresh history"
            onClick={() => void refetch()}
          >
            <RefreshCw className={cn("size-3.5", q.isFetching && commits.length > 0 && "animate-spin")} />
          </Button>
        </WithTooltip>
      </div>
      {q.error && commits.length === 0 ? (
        <div className="px-3 py-2 text-[11px] text-destructive">{String(q.error)}</div>
      ) : null}
      {commits.length === 0 ? (
        <div className="flex flex-1 items-center justify-center gap-2 px-4 text-center text-[12px] text-muted-foreground">
          {q.isFetching || !q.data ? <Loader2 className="size-4 animate-spin" /> : "No commits yet"}
        </div>
      ) : (
        <div
          ref={listRef}
          tabIndex={0}
          role="list"
          aria-label="Commit history"
          className="group/list min-h-0 flex-1 overflow-auto px-1.5 py-1 focus-visible:outline-none"
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              move(1);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              move(-1);
            } else if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              const row = rows[selected];
              if (row) toggle(row.commit.hash);
            } else if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              if (openHash) setOpenHash(null);
              else onBack();
            }
          }}
        >
          <ul className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
            {virtualItems.map((vItem) => {
              const i = vItem.index;
              const row = rows[i];
              if (!row) return null;
              return (
                <div
                  key={row.commit.hash}
                  data-index={i}
                  ref={virtualizer.measureElement}
                  className="absolute left-0 top-0 w-full"
                  style={{ transform: `translateY(${vItem.start}px)` }}
                >
                  <GitGraphRow
                    path={path}
                    row={row}
                    isHead={row.commit.hash === head}
                    canUndo={row.commit.hash === head && headUnpushed && row.commit.parents.length === 1}
                    open={openHash === row.commit.hash}
                    selected={i === selected}
                    onToggle={toggle}
                  />
                  {openHash === row.commit.hash ? <GitCommitFiles projectId={projectId} path={path} row={row} /> : null}
                </div>
              );
            })}
          </ul>
          {hasMore ? (
            <div className="flex justify-center py-2">
              <button
                type="button"
                disabled={loadingMore}
                className="flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground hover:text-foreground disabled:cursor-default"
                onClick={loadMore}
              >
                {loadingMore ? <Loader2 className="size-3 animate-spin" /> : null}
                {loadingMore ? "Loading…" : "Load more"}
              </button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
