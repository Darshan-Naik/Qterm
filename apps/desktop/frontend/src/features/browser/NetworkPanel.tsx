import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Search, Trash2 } from "lucide-react";
import { BrowserClearLogs, BrowserGetNetworkLog } from "../../../wailsjs/go/main/App";
import { cn } from "@/lib/utils";
import { NetworkRequestDetails } from "./NetworkRequestDetails";
import {
  formatDuration,
  formatSize,
  isFailedRequest,
  matchesRequest,
  networkRows,
  requestName,
  requestStatus,
  requestStatusClass,
} from "./networkLog";
import { useTabLog } from "./useTabLog";

const loadNetwork = (tabId: string) => BrowserGetNetworkLog(tabId).then(networkRows);

/** Tab network log inspector with filtering, status badges, and expandable request details. */
export function NetworkPanel({ tabId }: { tabId: string }) {
  const { entries, setEntries } = useTabLog(tabId, loadNetwork);
  const [filter, setFilter] = useState("");
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const pinnedRef = useRef(true);

  const failedCount = useMemo(() => entries.filter(isFailedRequest).length, [entries]);

  const visible = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    return entries.filter(
      (entry) => (!errorsOnly || isFailedRequest(entry)) && matchesRequest(entry, needle)
    );
  }, [entries, filter, errorsOnly]);

  useEffect(() => {
    const el = listRef.current;
    if (el && pinnedRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [visible.length]);

  const handleClear = async () => {
    setEntries([]);
    setExpandedId(null);
    await BrowserClearLogs(tabId).catch(() => {});
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col text-xs">
      <div className="flex shrink-0 items-center gap-1.5 border-b border-border/50 px-2 py-1">
        <div className="relative flex min-w-0 flex-1 items-center">
          <Search className="pointer-events-none absolute left-2 size-3 text-muted-foreground/70" />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter requests…"
            aria-label="Filter network requests"
            className="h-6 w-full rounded border border-input/80 bg-background pl-6 pr-2 text-[11px] outline-none placeholder:text-muted-foreground focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>
        <button
          type="button"
          aria-pressed={errorsOnly}
          onClick={() => setErrorsOnly((v) => !v)}
          className={cn(
            "h-6 shrink-0 cursor-pointer rounded px-2 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground",
            errorsOnly && "bg-destructive/15 text-destructive"
          )}
        >
          Errors{failedCount > 0 ? ` (${failedCount})` : ""}
        </button>
        <button
          type="button"
          aria-label="Clear logs"
          title="Clear logs"
          onClick={() => void handleClear()}
          className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <Trash2 className="size-3" />
        </button>
      </div>

      <div
        ref={listRef}
        className="min-h-0 flex-1 overflow-auto"
        onScroll={(e) => {
          const el = e.currentTarget;
          pinnedRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
        }}
      >
        {visible.length === 0 ? (
          <p className="px-3 py-6 text-center text-[11.5px] text-muted-foreground">
            {entries.length === 0
              ? "No requests recorded yet."
              : "No requests match the filter."}
          </p>
        ) : (
          <div className="divide-y divide-border/30">
            {visible.map((entry) => {
              const expanded = expandedId === entry.id;
              const failed = isFailedRequest(entry);
              const sizeText = formatSize(entry.sizeBytes);
              const timeText = formatDuration(entry.ms);
              return (
                <div key={entry.id} className="text-[11px]">
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => setExpandedId(expanded ? null : entry.id)}
                    className={cn(
                      "flex w-full cursor-pointer items-center gap-1.5 px-2 py-1 text-left transition-colors hover:bg-accent/50",
                      expanded && "bg-accent/40"
                    )}
                  >
                    {expanded ? (
                      <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
                    ) : (
                      <ChevronRight className="size-3 shrink-0 text-muted-foreground" />
                    )}
                    <span
                      className={cn(
                        "w-11 shrink-0 rounded px-1 py-px text-center font-mono text-[10px] font-medium tabular-nums",
                        requestStatusClass(entry)
                      )}
                    >
                      {requestStatus(entry)}
                    </span>
                    <span className="w-10 shrink-0 font-mono text-[10px] font-medium text-muted-foreground">
                      {entry.method}
                    </span>
                    <span
                      className={cn(
                        "min-w-0 flex-1 truncate font-mono",
                        failed ? "text-destructive" : "text-foreground"
                      )}
                      title={entry.url}
                    >
                      {requestName(entry.url)}
                    </span>
                    {entry.type ? (
                      <span className="hidden shrink-0 text-[10px] text-muted-foreground sm:inline">
                        {entry.type.toLowerCase()}
                      </span>
                    ) : null}
                    {sizeText ? (
                      <span className="shrink-0 tabular-nums text-[10px] text-muted-foreground">
                        {sizeText}
                      </span>
                    ) : null}
                    {timeText ? (
                      <span className="w-12 shrink-0 text-right tabular-nums text-[10px] text-muted-foreground">
                        {timeText}
                      </span>
                    ) : null}
                  </button>

                  {expanded ? <NetworkRequestDetails tabId={tabId} entry={entry} /> : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
