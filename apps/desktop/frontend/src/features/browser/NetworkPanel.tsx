import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Call } from "@wailsio/runtime";
import { ChevronDown, ChevronRight, Copy, RefreshCw, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatTime } from "@/lib/formatTime";

export type BrowserNetworkEntry = {
  id: string;
  method: string;
  url: string;
  status: number;
  type: string;
  error?: string;
  sizeBytes?: number;
  size?: number;
  ms?: number;
  durationMs?: number;
  at: number;
  requestHeaders?: Record<string, string>;
  responseHeaders?: Record<string, string>;
  postData?: string;
  body?: string;
};

type NetworkPanelProps = {
  tabId: string;
};

const POLL_MS = 1000;
const MAX_ROWS = 400;

function normalizeNetworkEntries(raw: unknown): BrowserNetworkEntry[] {
  let list: unknown[] = [];
  if (Array.isArray(raw)) {
    list = raw;
  } else if (raw && typeof raw === "object") {
    const obj = raw as { entries?: unknown; requests?: unknown; logs?: unknown };
    if (Array.isArray(obj.entries)) list = obj.entries;
    else if (Array.isArray(obj.requests)) list = obj.requests;
    else if (Array.isArray(obj.logs)) list = obj.logs;
  }
  const out: BrowserNetworkEntry[] = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const url = typeof rec.url === "string" ? rec.url : "";
    const method = typeof rec.method === "string" && rec.method ? rec.method.toUpperCase() : "GET";
    const status = typeof rec.status === "number" ? rec.status : 0;
    const type = typeof rec.type === "string" ? rec.type : "";
    const error = typeof rec.error === "string" && rec.error ? rec.error : undefined;
    const sizeBytes =
      typeof rec.sizeBytes === "number"
        ? rec.sizeBytes
        : typeof rec.size === "number"
          ? rec.size
          : undefined;
    const ms =
      typeof rec.ms === "number"
        ? rec.ms
        : typeof rec.durationMs === "number"
          ? rec.durationMs
          : undefined;
    const at = typeof rec.at === "number" ? rec.at : 0;
    const id =
      typeof rec.id === "string" && rec.id
        ? rec.id
        : `${at}-${i}-${method}-${url}`;
    out.push({
      id,
      method,
      url,
      status,
      type,
      error,
      sizeBytes,
      ms,
      at,
      requestHeaders: isHeaderMap(rec.requestHeaders) ? rec.requestHeaders : undefined,
      responseHeaders: isHeaderMap(rec.responseHeaders) ? rec.responseHeaders : undefined,
      postData: typeof rec.postData === "string" ? rec.postData : undefined,
      body: typeof rec.body === "string" ? rec.body : undefined,
    });
  }
  return out.slice(-MAX_ROWS);
}

function isHeaderMap(value: unknown): value is Record<string, string> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function isFailed(entry: BrowserNetworkEntry): boolean {
  return Boolean(entry.error) || entry.status === 0 || entry.status >= 400;
}

function statusBadgeClass(entry: BrowserNetworkEntry): string {
  if (entry.error || entry.status === 0 || entry.status >= 500) {
    return "bg-destructive/15 text-destructive";
  }
  if (entry.status >= 400) {
    return "bg-rose-500/15 text-rose-500";
  }
  if (entry.status >= 300) {
    return "bg-amber-500/15 text-amber-500";
  }
  if (entry.status >= 200) {
    return "bg-emerald-500/15 text-emerald-500";
  }
  return "bg-muted text-muted-foreground";
}

function statusLabel(entry: BrowserNetworkEntry): string {
  if (entry.error) return entry.error === "cancelled" ? "CANCEL" : "ERR";
  if (entry.status > 0) return String(entry.status);
  return "ERR";
}

function formatSize(bytes?: number): string {
  if (bytes === undefined || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} kB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function formatDuration(ms?: number): string {
  if (ms === undefined || ms < 0) return "";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

function shortName(url: string): string {
  try {
    const parsed = new URL(url);
    const last = parsed.pathname.split("/").filter(Boolean).pop();
    return (last ?? parsed.host) + parsed.search;
  } catch {
    return url;
  }
}

function prettyText(text: string): string {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}

function HeaderSection({ title, headers }: { title: string; headers: Record<string, string> }) {
  const keys = Object.keys(headers);
  if (keys.length === 0) return null;
  return (
    <div className="space-y-1">
      <div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
        {title}
      </div>
      <dl className="grid grid-cols-[minmax(6.5rem,auto)_1fr] gap-x-2 gap-y-0.5 font-mono text-[10.5px]">
        {keys.map((key) => (
          <div key={key} className="contents">
            <dt className="truncate text-muted-foreground">{key}</dt>
            <dd className="min-w-0 break-all text-foreground/90">{headers[key]}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Tab network log inspector with filtering, status badges, and expandable request details. */
export function NetworkPanel({ tabId }: NetworkPanelProps) {
  const [entries, setEntries] = useState<BrowserNetworkEntry[]>([]);
  const [filter, setFilter] = useState("");
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const pinnedRef = useRef(true);

  const fetchLog = useCallback(
    async (manual = false) => {
      if (manual) setRefreshing(true);
      try {
        const res = await Call.ByName("main.App.BrowserGetNetworkLog", tabId);
        setEntries(normalizeNetworkEntries(res));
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
      void Call.ByName("main.App.BrowserGetNetworkLog", tabId)
        .then((res) => {
          if (alive) setEntries(normalizeNetworkEntries(res));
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

  const failedCount = useMemo(() => entries.filter(isFailed).length, [entries]);

  const visible = useMemo(() => {
    const needle = filter.trim().toLowerCase();
    return entries.filter((entry) => {
      if (errorsOnly && !isFailed(entry)) return false;
      if (!needle) return true;
      return (
        entry.url.toLowerCase().includes(needle) ||
        entry.method.toLowerCase().includes(needle) ||
        entry.type.toLowerCase().includes(needle) ||
        String(entry.status).includes(needle) ||
        (entry.error?.toLowerCase().includes(needle) ?? false)
      );
    });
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
    try {
      await Call.ByName("main.App.BrowserClearLogs", tabId);
    } catch {
      // Already cleared locally.
    }
  };

  const copyText = (value: string, label: string) => {
    void navigator.clipboard.writeText(value).then(
      () => toast.success(`${label} copied`),
      () => toast.error(`Couldn't copy ${label.toLowerCase()}`)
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
          aria-label="Refresh network log"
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
              ? "No requests recorded yet."
              : "No requests match the filter."}
          </p>
        ) : (
          <div className="divide-y divide-border/30">
            {visible.map((entry) => {
              const expanded = expandedId === entry.id;
              const failed = isFailed(entry);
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
                        statusBadgeClass(entry)
                      )}
                    >
                      {statusLabel(entry)}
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
                      {shortName(entry.url)}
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

                  {expanded ? (
                    <div className="space-y-2 border-t border-border/40 bg-muted/20 px-3 py-2 text-[11px]">
                      <div className="flex items-start gap-2">
                        <span className="min-w-0 flex-1 select-text break-all font-mono text-[10.5px] text-foreground">
                          {entry.url}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyText(entry.url, "URL")}
                          aria-label="Copy URL"
                          title="Copy URL"
                          className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                        >
                          <Copy className="size-3" />
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10.5px] text-muted-foreground">
                        <span>
                          Method <span className="font-mono text-foreground">{entry.method}</span>
                        </span>
                        <span>
                          Status{" "}
                          <span className={cn("font-mono text-foreground", failed && "text-destructive")}>
                            {entry.error || entry.status || "failed"}
                          </span>
                        </span>
                        {entry.type ? (
                          <span>
                            Type <span className="text-foreground">{entry.type.toLowerCase()}</span>
                          </span>
                        ) : null}
                        {sizeText ? (
                          <span>
                            Size <span className="tabular-nums text-foreground">{sizeText}</span>
                          </span>
                        ) : null}
                        {timeText ? (
                          <span>
                            Duration <span className="tabular-nums text-foreground">{timeText}</span>
                          </span>
                        ) : null}
                        {entry.at ? (
                          <span>
                            At <span className="tabular-nums text-foreground">{formatTime(entry.at)}</span>
                          </span>
                        ) : null}
                      </div>
                      {entry.postData ? (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                              Payload
                            </span>
                            <button
                              type="button"
                              onClick={() => copyText(entry.postData!, "Payload")}
                              className="cursor-pointer text-[10px] text-muted-foreground hover:text-foreground"
                            >
                              Copy
                            </button>
                          </div>
                          <pre className="max-h-36 select-text overflow-auto whitespace-pre-wrap break-all rounded border border-border/50 bg-background p-1.5 font-mono text-[10.5px]">
                            {prettyText(entry.postData)}
                          </pre>
                        </div>
                      ) : null}
                      {entry.body ? (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                              Response
                            </span>
                            <button
                              type="button"
                              onClick={() => copyText(entry.body!, "Response")}
                              className="cursor-pointer text-[10px] text-muted-foreground hover:text-foreground"
                            >
                              Copy
                            </button>
                          </div>
                          <pre className="max-h-36 select-text overflow-auto whitespace-pre-wrap break-all rounded border border-border/50 bg-background p-1.5 font-mono text-[10.5px]">
                            {prettyText(entry.body)}
                          </pre>
                        </div>
                      ) : null}
                      {entry.responseHeaders ? (
                        <HeaderSection title="Response headers" headers={entry.responseHeaders} />
                      ) : null}
                      {entry.requestHeaders ? (
                        <HeaderSection title="Request headers" headers={entry.requestHeaders} />
                      ) : null}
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
