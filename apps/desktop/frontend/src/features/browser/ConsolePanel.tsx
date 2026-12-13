import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Call } from "@wailsio/runtime";
import { ChevronDown, ChevronRight, Copy, RefreshCw, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatTime } from "@/lib/formatTime";

export type BrowserConsoleEntry = {
  id: string;
  level: string;
  text: string;
  source?: string;
  at: number;
};

type LevelFilter = "all" | "error" | "warn";

type ConsolePanelProps = {
  tabId: string;
};

const POLL_MS = 1000;
const MAX_ROWS = 400;

function normalizeLevel(raw: unknown): string {
  const s = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (s === "warning") return "warn";
  return s || "log";
}

function normalizeConsoleEntries(raw: unknown): BrowserConsoleEntry[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (raw && typeof raw === "object") {
    const obj = raw as { entries?: unknown; logs?: unknown; console?: unknown };
    if (Array.isArray(obj.entries)) list = obj.entries;
    else if (Array.isArray(obj.logs)) list = obj.logs;
    else if (Array.isArray(obj.console)) list = obj.console;
  }
  const out: BrowserConsoleEntry[] = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const level = normalizeLevel(rec.level);
    const text =
      typeof rec.text === "string"
        ? rec.text
        : typeof rec.message === "string"
          ? rec.message
          : "";
    const source = typeof rec.source === "string" && rec.source ? rec.source : undefined;
    const at =
      typeof rec.at === "number"
        ? rec.at
        : typeof rec.at === "string"
          ? Date.parse(rec.at) || 0
          : 0;
    const id = typeof rec.id === "string" && rec.id ? rec.id : `${at}-${i}-${level}`;
    out.push({ id, level, text, source, at });
  }
  return out.slice(-MAX_ROWS);
}

function levelBadgeClass(level: string): string {
  switch (level) {
    case "error":
      return "bg-destructive/15 text-destructive";
    case "warn":
      return "bg-amber-500/15 text-amber-500";
    case "info":
      return "bg-sky-500/15 text-sky-500";
    case "debug":
      return "bg-violet-500/15 text-violet-400";
    default:
      return "bg-muted text-muted-foreground";
  }
}

function levelRowClass(level: string): string {
  if (level === "error") return "text-destructive";
  if (level === "warn") return "text-amber-500";
  return "text-foreground";
}

function shortSource(source: string): string {
  try {
    const parsed = new URL(source);
    const last = parsed.pathname.split("/").filter(Boolean).pop();
    return last || parsed.host;
  } catch {
    const slash = source.lastIndexOf("/");
    return slash >= 0 ? source.slice(slash + 1) : source;
  }
}

/** Tab console log inspector with level filters, search, and expandable message details. */
export function ConsolePanel({ tabId }: ConsolePanelProps) {
  const [entries, setEntries] = useState<BrowserConsoleEntry[]>([]);
  const [filter, setFilter] = useState("");
  const [levelFilter, setLevelFilter] = useState<LevelFilter>("all");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const pinnedRef = useRef(true);

  const fetchLog = useCallback(
    async (manual = false) => {
      if (manual) setRefreshing(true);
      try {
        const res = await Call.ByName("main.App.BrowserGetConsoleLog", tabId);
        setEntries(normalizeConsoleEntries(res));
      } catch {
        // Keep previous entries if a poll fails transiently.
      } finally {
        if (manual) setRefreshing(false);
      }
    },
    [tabId]
  );

  useEffect(() => {
    setEntries([]);
    setExpandedId(null);
    let alive = true;
    const poll = () => {
      void Call.ByName("main.App.BrowserGetConsoleLog", tabId)
        .then((res) => {
          if (alive) setEntries(normalizeConsoleEntries(res));
        })
        .catch(() => {});
    };
    poll();
    const timer = window.setInterval(poll, POLL_MS);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [tabId]);

  const counts = useMemo(() => {
    let errors = 0;
    let warns = 0;
    for (const e of entries) {
      if (e.level === "error") errors++;
      else if (e.level === "warn") warns++;
    }
    return { errors, warns };
  }, [entries]);

  const visible = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    return entries.filter((entry) => {
      if (levelFilter === "error" && entry.level !== "error") return false;
      if (levelFilter === "warn" && entry.level !== "warn") return false;
      if (!needle) return true;
      return (
        entry.text.toLowerCase().includes(needle) ||
        entry.level.toLowerCase().includes(needle) ||
        (entry.source?.toLowerCase().includes(needle) ?? false)
      );
    });
  }, [entries, filter, levelFilter]);

  useEffect(() => {
    const el = listRef.current;
    if (el && pinnedRef.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [visible.length]);

  const handleClear = async () => {
    setEntries([]);
    setExpandedId(null);
    try {
      await Call.ByName("main.App.BrowserClearLogs", tabId);
    } catch {
      // Already cleared locally.
    }
  };

  const copyMessage = (text: string) => {
    void navigator.clipboard.writeText(text).then(
      () => toast.success("Log message copied"),
      () => toast.error("Couldn't copy log message")
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col text-xs">
      <div className="flex shrink-0 items-center gap-1.5 border-b border-border/50 px-2 py-1">
        <div className="relative flex min-w-0 flex-1 items-center">
          <Search className="pointer-events-none absolute left-2 size-3 text-muted-foreground/70" />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter console…"
            aria-label="Filter console logs"
            className="h-6 w-full rounded border border-input/80 bg-background pl-6 pr-2 text-[11px] outline-none placeholder:text-muted-foreground focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>
        <button
          type="button"
          aria-pressed={levelFilter === "error"}
          onClick={() => setLevelFilter((cur) => (cur === "error" ? "all" : "error"))}
          className={cn(
            "h-6 shrink-0 cursor-pointer rounded px-1.5 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground",
            levelFilter === "error" && "bg-destructive/15 text-destructive"
          )}
        >
          Errors{counts.errors > 0 ? ` (${counts.errors})` : ""}
        </button>
        <button
          type="button"
          aria-pressed={levelFilter === "warn"}
          onClick={() => setLevelFilter((cur) => (cur === "warn" ? "all" : "warn"))}
          className={cn(
            "h-6 shrink-0 cursor-pointer rounded px-1.5 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground",
            levelFilter === "warn" && "bg-amber-500/15 text-amber-500"
          )}
        >
          Warns{counts.warns > 0 ? ` (${counts.warns})` : ""}
        </button>
        <button
          type="button"
          aria-label="Refresh console log"
          title="Refresh"
          onClick={() => void fetchLog(true)}
          className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
        >
          <RefreshCw className={cn("size-3", refreshing && "animate-spin")} />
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
              ? "No console messages yet."
              : "No console messages match the filter."}
          </p>
        ) : (
          <div className="divide-y divide-border/30">
            {visible.map((entry) => {
              const expanded = expandedId === entry.id;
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
                        "w-11 shrink-0 rounded px-1 py-px text-center font-mono text-[10px] font-medium uppercase",
                        levelBadgeClass(entry.level)
                      )}
                    >
                      {entry.level}
                    </span>
                    <span
                      className={cn(
                        "min-w-0 flex-1 truncate font-mono",
                        levelRowClass(entry.level)
                      )}
                      title={entry.text}
                    >
                      {entry.text || "(empty)"}
                    </span>
                    {entry.source ? (
                      <span
                        className="hidden max-w-28 shrink-0 truncate font-mono text-[10px] text-muted-foreground sm:inline"
                        title={entry.source}
                      >
                        {shortSource(entry.source)}
                      </span>
                    ) : null}
                    {entry.at ? (
                      <span className="shrink-0 tabular-nums text-[10px] text-muted-foreground">
                        {formatTime(entry.at)}
                      </span>
                    ) : null}
                  </button>

                  {expanded ? (
                    <div className="space-y-1.5 border-t border-border/40 bg-muted/20 px-3 py-2 text-[11px]">
                      <div className="flex items-start gap-2">
                        <pre className="min-w-0 flex-1 select-text whitespace-pre-wrap break-words font-mono text-[10.5px] leading-relaxed text-foreground">
                          {entry.text || "(empty)"}
                        </pre>
                        <button
                          type="button"
                          onClick={() => copyMessage(entry.text)}
                          aria-label="Copy message"
                          title="Copy message"
                          className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                        >
                          <Copy className="size-3" />
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10.5px] text-muted-foreground">
                        {entry.source ? (
                          <span className="select-text break-all font-mono">
                            Source: {entry.source}
                          </span>
                        ) : null}
                        {entry.at ? (
                          <span className="tabular-nums">At {formatTime(entry.at)}</span>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
