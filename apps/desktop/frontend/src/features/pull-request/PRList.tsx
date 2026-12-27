import { useEffect, useId, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { motion } from "motion/react";
import { Loader2 } from "lucide-react";
import { formatTime } from "@/lib/formatTime";
import { MOTION_SPRING_PILL } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { usePullRequestList } from "./queries";
import { PRStateIcon } from "./PRStateIcon";
import { CHECK_DOT, CHECKS_LABEL, errorText } from "./types";

const PR_ROW_ESTIMATE = 46;

/** Open or closed PRs: the newest few, or a title / #number search. */
export function PRList({ path, onOpen }: { path: string; onOpen: (number: number) => void }) {
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [state, setState] = useState<"open" | "closed">("open");
  const scrollRef = useRef<HTMLDivElement>(null);
  const pillId = useId();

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
          className="h-8 min-w-0 flex-1 rounded-md bg-secondary/70 px-2.5 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
        />
        <div role="radiogroup" aria-label="State" className="flex overflow-hidden rounded-md p-0.5 ring-1 ring-input">
          {(["open", "closed"] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={state === s}
              onClick={() => setState(s)}
              className={cn(
                "relative cursor-pointer rounded-sm px-2 py-0.5 text-[11px] capitalize transition-colors",
                state === s ? "text-foreground" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {state === s ? (
                <motion.span
                  layoutId={`pr-state-${pillId}`}
                  aria-hidden
                  transition={MOTION_SPRING_PILL}
                  className="pointer-events-none absolute inset-0 rounded-sm bg-accent"
                />
              ) : null}
              <span className="relative z-[1]">{s}</span>
            </button>
          ))}
        </div>
      </div>
      {!data ? (
        list.error ? (
          <p className="py-6 text-center text-xs text-muted-foreground">{errorText(list.error)}</p>
        ) : (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Loading
          </div>
        )
      ) : !data.available ? (
        <p className="py-6 text-center text-xs text-muted-foreground">{data.reason || "Pull requests are unavailable."}</p>
      ) : prs.length === 0 ? (
        <p className="py-6 text-center text-xs text-muted-foreground">
          {debounced ? "No matches." : `No ${state} pull requests.`}
        </p>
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
                    className="flex w-full cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-none"
                  >
                    <PRStateIcon state={pr.state} className="mt-0.5 size-3.5" />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-[12.5px]">{pr.title}</span>
                      <span className="truncate text-[11px] text-muted-foreground">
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
            <p className="px-2 pt-2 text-[11px] text-muted-foreground">Showing the newest. Search for older ones.</p>
          ) : null}
        </div>
      )}
    </div>
  );
}
