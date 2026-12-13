import { useEffect, useMemo, useRef, useState } from "react";
import { Call } from "@wailsio/runtime";
import { X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { displayUrl, matchHistory } from "./address";
import { recentHistory } from "./actions";
import { notifyOcclusionChange } from "./occlusion";
import type { BrowserHistoryEntry } from "./types";

const REMOVED_HISTORY_KEY = "qterm.browser.removedHistory";

function loadRemovedHistory(): Set<string> {
  try {
    const raw = window.localStorage.getItem(REMOVED_HISTORY_KEY);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? new Set(parsed.filter((u): u is string => typeof u === "string"))
      : new Set();
  } catch {
    return new Set();
  }
}

function saveRemovedHistory(urls: Set<string>) {
  try {
    window.localStorage.setItem(REMOVED_HISTORY_KEY, JSON.stringify([...urls].slice(-200)));
  } catch {
    /* ignore storage errors */
  }
}

type BrowserAddressBarProps = {
  url: string;
  focusToken: number;
  onSubmit: (input: string) => void;
};

/** The address field: a URL or words to search, with removable history suggestions. */
export function BrowserAddressBar({ url, focusToken, onSubmit }: BrowserAddressBarProps) {
  const [draft, setDraft] = useState(url);
  const [editing, setEditing] = useState(false);
  const [history, setHistory] = useState<BrowserHistoryEntry[]>([]);
  const [removed, setRemoved] = useState<Set<string>>(() => loadRemovedHistory());
  const [pick, setPick] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editing) setDraft(url === "about:blank" ? "" : url);
  }, [url, editing]);

  useEffect(() => {
    if (focusToken > 0) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [focusToken]);

  const visibleHistory = useMemo(
    () => (removed.size === 0 ? history : history.filter((row) => !removed.has(row.url))),
    [history, removed]
  );

  const suggestions = editing && draft !== url ? matchHistory(visibleHistory, draft) : [];
  const open = suggestions.length > 0;

  useEffect(() => {
    notifyOcclusionChange();
  }, [open]);

  const removeHistoryEntry = (entryUrl: string) => {
    setRemoved((prev) => {
      const next = new Set(prev);
      next.add(entryUrl);
      saveRemovedHistory(next);
      return next;
    });
    setHistory((prev) => prev.filter((row) => row.url !== entryUrl));
    setPick((p) => Math.min(p, Math.max(-1, suggestions.length - 2)));
    void Call.ByName("main.App.BrowserDeleteHistory", entryUrl).catch(() => undefined);
  };

  const submit = (value: string) => {
    const text = value.trim();
    if (!text) return;
    setEditing(false);
    inputRef.current?.blur();
    onSubmit(text);
  };

  return (
    <div className="relative min-w-0 flex-1">
      <Input
        ref={inputRef}
        value={editing ? draft : displayUrl(url) || draft}
        onChange={(e) => {
          setDraft(e.target.value);
          setPick(-1);
        }}
        onFocus={(e) => {
          setEditing(true);
          setDraft(url === "about:blank" ? "" : url);
          setHistory(recentHistory(setHistory));
          const target = e.currentTarget;
          requestAnimationFrame(() => target.select());
        }}
        onBlur={() => {
          setEditing(false);
          setPick(-1);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            submit(pick >= 0 && suggestions[pick] ? suggestions[pick].url : draft);
          } else if (e.key === "Escape") {
            e.preventDefault();
            setDraft(url);
            e.currentTarget.blur();
          } else if (e.key === "ArrowDown" && open) {
            e.preventDefault();
            setPick((p) => Math.min(suggestions.length - 1, p + 1));
          } else if (e.key === "ArrowUp" && open) {
            e.preventDefault();
            setPick((p) => Math.max(-1, p - 1));
          }
        }}
        placeholder="Search or type a URL"
        className="h-7 w-full rounded-md border border-input bg-transparent px-2.5 text-[12px] placeholder:text-muted-foreground focus-visible:ring-1"
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        aria-label="Address"
      />
      {open ? (
        <ul
          data-native-occluder=""
          className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-md border border-border/60 bg-popover py-1 shadow-lg"
        >
          {suggestions.map((row, i) => (
            <li
              key={row.url}
              className={cn(
                "group/sug flex items-center",
                i === pick ? "bg-accent" : "hover:bg-accent/60"
              )}
            >
              <button
                type="button"
                className="flex min-w-0 flex-1 flex-col px-2.5 py-1 text-left"
                onMouseDown={(e) => {
                  e.preventDefault();
                  submit(row.url);
                }}
              >
                <span className="truncate text-[12px]">{row.title || displayUrl(row.url)}</span>
                <span className="truncate text-[10.5px] text-muted-foreground">{displayUrl(row.url)}</span>
              </button>
              <button
                type="button"
                aria-label={`Remove ${displayUrl(row.url)} from suggestions`}
                title="Remove from history"
                className="mr-1.5 flex size-5 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground group-hover/sug:opacity-100 focus-visible:opacity-100"
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  removeHistoryEntry(row.url);
                }}
              >
                <X className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
