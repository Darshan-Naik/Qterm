import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  PanelLeftClose,
  Plus,
  RotateCw,
  X,
} from "lucide-react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import {
  BrowserClose,
  BrowserFocus,
  BrowserHistory,
  BrowserListTabs,
  BrowserNavigate,
  BrowserOpen,
  BrowserOpenExternal,
  BrowserReload,
} from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { WithTooltip } from "@/components/ui/tooltip";
import { redockPanel, undockBrowserPanel } from "@/features/panels";
import { handleTitlebarDoubleClick } from "@/lib/window";
import { useUI } from "@/store/ui";
import { cn } from "@/lib/utils";
import { closeBrowserPanel } from "./open";
import type { BrowserHistoryEntry, BrowserTab } from "./types";

export function BrowserPanel({
  embedded = false,
  undocked = false,
}: {
  embedded?: boolean;
  undocked?: boolean;
}) {
  const browserPanel = useUI((s) => s.browserPanel);
  const [tabs, setTabs] = useState<BrowserTab[]>([]);
  const [history, setHistory] = useState<BrowserHistoryEntry[]>([]);
  const [urlDraft, setUrlDraft] = useState("https://");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const urlFocusedRef = useRef(false);

  const projectId = browserPanel?.projectId;

  const refresh = useCallback(() => {
    if (!projectId) return;
    void BrowserListTabs(projectId)
      .then((list) => setTabs(((list as BrowserTab[]) || []).slice()))
      .catch((e) => setError(String((e as { message?: string })?.message || e || "Could not load tabs")));
    void BrowserHistory(12)
      .then((list) => setHistory(((list as BrowserHistoryEntry[]) || []).slice()))
      .catch(() => {
        /* non-fatal */
      });
  }, [projectId]);

  useEffect(() => {
    refresh();
    const off = EventsOn("browser:changed", () => refresh());
    return () => off?.();
  }, [refresh]);

  useEffect(() => {
    if (urlFocusedRef.current) return;
    const focused = tabs.find((t) => t.focused) || tabs[tabs.length - 1];
    if (focused?.url) setUrlDraft(focused.url);
  }, [tabs]);

  if (!projectId) return null;

  const active = tabs.find((t) => t.focused) || tabs[tabs.length - 1] || null;
  const activeIndex = active ? tabs.findIndex((t) => t.id === active.id) : -1;

  const openUrl = async (raw: string, focus = true) => {
    const url = raw.trim();
    if (!url) return;
    setBusy(true);
    setError(null);
    try {
      if (active) {
        await BrowserNavigate(active.id, url);
      } else {
        await BrowserOpen(projectId, url, focus);
      }
      refresh();
    } catch (e) {
      setError(String((e as { message?: string })?.message || e || "Could not open"));
    } finally {
      setBusy(false);
    }
  };

  const newTab = async () => {
    setBusy(true);
    setError(null);
    try {
      await BrowserOpen(projectId, urlDraft.trim() || "https://example.com", true);
      refresh();
    } catch (e) {
      setError(String((e as { message?: string })?.message || e || "Could not open"));
    } finally {
      setBusy(false);
    }
  };

  const focusTab = (tab: BrowserTab) => {
    setError(null);
    void BrowserFocus(tab.id)
      .then(() => {
        setUrlDraft(tab.url);
        refresh();
      })
      .catch((e) => setError(String((e as { message?: string })?.message || e || "Could not focus tab")));
  };

  const closeTab = (tabId: string) => {
    setError(null);
    void BrowserClose(tabId)
      .then(() => refresh())
      .catch((e) => setError(String((e as { message?: string })?.message || e || "Could not close tab")));
  };

  const focusAt = (index: number) => {
    const tab = tabs[index];
    if (!tab) return;
    focusTab(tab);
  };

  return (
    <aside
      className={
        embedded
          ? "flex h-full min-h-0 w-full flex-col bg-sidebar text-sidebar-foreground"
          : "flex h-full w-[320px] shrink-0 flex-col border-r border-border/60 bg-background"
      }
    >
      {/* Single unified top bar: nav, address, new tab, external, undock/close */}
      <form
        className={cn(
          "flex h-10 shrink-0 items-center gap-1 border-b border-border/50 pr-1.5",
          undocked ? "titlebar-drag" : "pl-1.5 titlebar-no-drag"
        )}
        style={undocked ? { paddingLeft: "var(--traffic-inset)" } : undefined}
        onDoubleClick={undocked ? handleTitlebarDoubleClick : undefined}
        onSubmit={(e) => {
          e.preventDefault();
          void openUrl(urlDraft);
        }}
      >
        <div className="flex shrink-0 items-center titlebar-no-drag">
          <WithTooltip label="Previous tab">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-7 shrink-0 text-muted-foreground"
              disabled={activeIndex <= 0}
              aria-label="Previous tab"
              onClick={() => focusAt(activeIndex - 1)}
            >
              <ArrowLeft className="size-3.5" />
            </Button>
          </WithTooltip>
          <WithTooltip label="Next tab">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-7 shrink-0 text-muted-foreground"
              disabled={activeIndex < 0 || activeIndex >= tabs.length - 1}
              aria-label="Next tab"
              onClick={() => focusAt(activeIndex + 1)}
            >
              <ArrowRight className="size-3.5" />
            </Button>
          </WithTooltip>
          <WithTooltip label="Reload page">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-7 shrink-0 text-muted-foreground"
              disabled={busy || !active}
              aria-label="Reload page"
              onClick={() => {
                if (!active) return;
                void BrowserReload(active.id).catch((e) =>
                  setError(String((e as { message?: string })?.message || e || "Could not reload"))
                );
              }}
            >
              <RotateCw className="size-3.5" />
            </Button>
          </WithTooltip>
        </div>

        <Input
          value={urlDraft}
          onChange={(e) => setUrlDraft(e.target.value)}
          onFocus={() => {
            urlFocusedRef.current = true;
          }}
          onBlur={() => {
            urlFocusedRef.current = false;
          }}
          placeholder="https://"
          className="h-7 min-w-0 flex-1 rounded-full border-border/50 bg-background/80 px-2.5 font-mono text-[11px] titlebar-no-drag"
          spellCheck={false}
          aria-label="Browser address"
        />

        <div className="flex shrink-0 items-center titlebar-no-drag">
          <WithTooltip label="New tab">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-7 text-muted-foreground"
              disabled={busy}
              aria-label="New tab"
              onClick={() => void newTab()}
            >
              <Plus className="size-3.5" />
            </Button>
          </WithTooltip>
          <WithTooltip label="Open in system browser">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-7 shrink-0 text-muted-foreground"
              disabled={busy || !urlDraft.trim()}
              aria-label="Open in system browser"
              onClick={() => {
                void BrowserOpenExternal(urlDraft.trim()).catch((e) =>
                  setError(String((e as { message?: string })?.message || e || "Could not open"))
                );
              }}
            >
              <ExternalLink className="size-3.5" />
            </Button>
          </WithTooltip>
          {!undocked ? (
            <>
              <WithTooltip label="Open in window">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-7 text-muted-foreground"
                  aria-label="Open in window"
                  onClick={() => void undockBrowserPanel()}
                >
                  <PanelLeftClose className="size-3.5" />
                </Button>
              </WithTooltip>
              <WithTooltip label="Close browser">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-7 text-muted-foreground"
                  aria-label="Close browser"
                  onClick={() => closeBrowserPanel()}
                >
                  <X className="size-3.5" />
                </Button>
              </WithTooltip>
            </>
          ) : (
            <WithTooltip label="Dock browser">
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-7 text-muted-foreground"
                aria-label="Dock browser"
                onClick={() => void redockPanel("browser")}
              >
                <X className="size-3.5" />
              </Button>
            </WithTooltip>
          )}
        </div>
      </form>

      {tabs.length > 1 ? (
        <div className="flex shrink-0 items-center gap-0.5 overflow-x-auto border-b border-border/40 px-1.5 py-1">
          {tabs.map((tab) => {
            const isActive = tab.focused || tab.id === active?.id;
            return (
              <div
                key={tab.id}
                className={cn(
                  "group flex max-w-[10rem] items-center rounded-md text-[11px] leading-snug",
                  isActive
                    ? "bg-accent/70 text-foreground"
                    : "text-muted-foreground hover:bg-accent/40 hover:text-foreground"
                )}
              >
                <button
                  type="button"
                  className="min-w-0 flex-1 truncate py-1 pl-2 pr-1 text-left"
                  title={tab.url}
                  onClick={() => focusTab(tab)}
                >
                  {tab.title || tab.url}
                </button>
                <button
                  type="button"
                  aria-label={`Close ${tab.title || tab.url}`}
                  className="mr-0.5 shrink-0 rounded p-0.5 opacity-0 transition-opacity hover:bg-background focus-visible:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100"
                  onClick={() => closeTab(tab.id)}
                >
                  <X className="size-3" />
                </button>
              </div>
            );
          })}
        </div>
      ) : null}

      {error ? (
        <div className="px-3 py-2 text-[11px] text-destructive">{error}</div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {active ? (
          <div className="mb-3 rounded-lg border border-border/50 bg-background/50 p-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-[12.5px] font-medium leading-snug">
                  {active.title || active.url}
                </div>
                <div className="mt-0.5 truncate font-mono text-[10.5px] text-muted-foreground">
                  {active.url}
                </div>
                {active.inApp === false ? (
                  <div className="mt-1 text-[10px] text-muted-foreground">Opened in system browser</div>
                ) : null}
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 shrink-0 px-2 text-[11px]"
                onClick={() => focusTab(active)}
              >
                Focus
              </Button>
            </div>
          </div>
        ) : (
          <p className="px-1 pb-3 text-[12px] leading-snug text-muted-foreground">
            Enter a URL above to load an in-app browser window. Agents can snapshot, act, and
            annotate the same tabs.
          </p>
        )}

        {history.length > 0 ? (
          <>
            <div className="mb-2 px-1 text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
              Recent
            </div>
            <ul className="space-y-0.5">
              {history.map((entry) => (
                <li key={`${entry.url}-${entry.lastVisitAt}`}>
                  <button
                    type="button"
                    className="flex w-full flex-col rounded-md px-2 py-1.5 text-left hover:bg-accent/60"
                    onClick={() => {
                      setUrlDraft(entry.url);
                      void openUrl(entry.url);
                    }}
                  >
                    <span className="truncate text-[12px] leading-snug">
                      {entry.title || entry.url}
                    </span>
                    <span className="truncate font-mono text-[10.5px] text-muted-foreground">
                      {entry.url}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </aside>
  );
}
