import { useEffect, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { CircleAlert, GitPullRequest } from "lucide-react";
import { DelayedLoading } from "@/components/ui/delayed-loading";
import { EmptyState } from "@/components/ui/empty-state";
import { Segmented } from "@/components/ui/segmented";
import { formatTime } from "@/lib/formatTime";
import { cn } from "@/lib/utils";
import { usePullRequestList } from "./queries";
import { PRStateIcon } from "./PRStateIcon";
import { CHECK_DOT, CHECKS_LABEL, errorText } from "./types";

const PR_ROW_ESTIMATE = 46;
const STATE_OPTIONS = [
  { value: "open", label: "Open" },
  { value: "closed", label: "Closed" },
] as const;

/** Open or closed PRs: the newest few, or a title / #number search. */
export function PRList({ path, onOpen }: { path: string; onOpen: (number: number) => void }) {
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [state, setState] = useState<"open" | "closed">("open");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(query.trim()), 300);
    return () => window.clearTimeout(t);
  }, [query]);

  const list = usePullRequestList(path, debounced, state, true);
  const data = list.data;
  const prs = data?.available ? data.prs : [];

  const virtualizer = useVirtualizer({
    count: prs.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => PR_ROW_ESTIMATE,
    overscan: 15,
  });

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex shrink-0 items-center gap-2">
        <input
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && query) {
              e.stopPropagation();
              setQuery("");
            }
          }}
          placeholder="Search by title or #number"
          aria-label="Search pull requests"
          className="h-8 min-w-0 flex-1 rounded-md bg-secondary/70 px-2.5 text-sm outline-none focus-ring"
        />
        <Segmented label="State" options={STATE_OPTIONS} value={state} onChange={setState} size="md" />
      </div>
      {!data ? (
        list.error ? (
          <EmptyState look="compact" icon={CircleAlert} title="Couldn’t load pull requests" description={errorText(list.error)} />
        ) : (
          <DelayedLoading label="Loading pull requests…" />
        )
      ) : !data.available ? (
        <EmptyState
          look="compact"
          icon={GitPullRequest}
          title="Pull requests aren’t available"
          description={data.reason || undefined}
        />
      ) : prs.length === 0 ? (
        <EmptyState
          look="compact"
          icon={GitPullRequest}
          title={debounced ? "No matching pull requests" : `No ${state} pull requests`}
        />
      ) : (
        <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto">
          <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
            {virtualizer.getVirtualItems().map((vItem) => {
              const pr = prs[vItem.index];
              if (!pr) return null;
              const ts = Date.parse(pr.updatedAt);
              return (
                <div
                  key={pr.number}
                  data-index={vItem.index}
                  ref={virtualizer.measureElement}
                  className="absolute left-0 top-0 w-full"
                  style={{ transform: `translateY(${vItem.start}px)` }}
                >
                  <button
                    type="button"
                    onClick={() => onOpen(pr.number)}
                    className="flex w-full cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-left hover:bg-hover focus-visible:bg-accent focus-visible:outline-none"
                  >
                    <PRStateIcon state={pr.state} className="mt-0.5 size-3.5" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm">{pr.title}</span>
                      <span className="truncate text-meta text-muted-foreground">
                        #{pr.number} · {pr.author}
                        {Number.isFinite(ts) ? ` · ${formatTime(ts)}` : ""}
                      </span>
                    </span>
                    {pr.checks !== "none" ? (
                      <span
                        role="img"
                        aria-label={CHECKS_LABEL[pr.checks]}
                        title={CHECKS_LABEL[pr.checks]}
                        className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", CHECK_DOT[pr.checks])}
                      />
                    ) : null}
                  </button>
                </div>
              );
            })}
          </div>
          {data.more ? (
            <p className="px-2 pt-2 text-meta text-muted-foreground">Showing the newest. Search for older ones.</p>
          ) : null}
        </div>
      )}
    </div>
  );
}
