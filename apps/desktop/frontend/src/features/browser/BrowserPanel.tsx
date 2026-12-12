import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Globe,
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
import { undockBrowserPanel } from "@/features/panels";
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
  const project = useUI((s) =>
    browserPanel ? s.projects.find((p) => p.id === browserPanel.projectId) ?? null : null
  );
  const [tabs, setTabs] = useState<BrowserTab[]>([]);
  const [history, setHistory] = useState<BrowserHistoryEntry[]>([]);
  const [urlDraft, setUrlDraft] = useState("https://");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const projectId = browserPanel?.projectId;

  const refresh = useCallback(() => {
    if (!projectId) return;
    void BrowserListTabs(projectId).then((list) => setTabs(((list as BrowserTab[]) || []).slice()));
    void BrowserHistory(12).then((list) =>
      setHistory(((list as BrowserHistoryEntry[]) || []).slice())
    );
  }, [projectId]);

  useEffect(() => {
    refresh();
    const off = EventsOn("browser:changed", () => refresh());
    return () => off?.();
  }, [refresh]);

  useEffect(() => {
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

  const focusAt = (index: number) => {
    const tab = tabs[index];
    if (!tab) return;
    void BrowserFocus(tab.id).then(() => {
      setUrlDraft(tab.url);
      refresh();
    });
  };

  return (
    <aside
      className={
        embedded
          ? "flex h-full min-h-0 w-full flex-col bg-sidebar text-sidebar-foreground"
          : "flex h-full w-[320px] shrink-0 flex-col border-r border-border/60 bg-background"
      }
    >
      {/* Tab strip lives inside the browser surface */}
      <div className="flex h-9 shrink-0 items-center gap-1 border-b border-border/50 px-1.5 titlebar-no-drag">
        <Globe className="ml-1 size-3.5 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1 truncate px-1 text-[12px] font-medium">
          Browser{project?.name ? ` · ${project.name}` : ""}
        </div>
        <WithTooltip label="New tab">
          <Button
            size="icon"
            variant="ghost"
            className="size-7 text-muted-foreground"
            disabled={busy}
            onClick={() => void newTab()}
          >
            <Plus className="size-3.5" />
          </Button>
        </WithTooltip>
        {!undocked ? (
          <>
            <WithTooltip label="Open in window">
              <Button
                size="icon"
                variant="ghost"
                className="size-7 text-muted-foreground"
                onClick={() => void undockBrowserPanel()}
              >
                <PanelLeftClose className="size-3.5" />
              </Button>
            </WithTooltip>
            <WithTooltip label="Close browser">
              <Button
                size="icon"
                variant="ghost"
                className="size-7 text-muted-foreground"
                onClick={() => closeBrowserPanel()}
              >
                <X className="size-3.5" />
              </Button>
            </WithTooltip>
          </>
        ) : null}
      </div>

      {tabs.length > 0 ? (
        <div className="flex shrink-0 items-center gap-0.5 overflow-x-auto border-b border-border/40 px-1.5 py-1">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={cn(
                "group flex max-w-[9rem] items-center gap-1 rounded-md px-2 py-1 text-left text-[11px] leading-snug",
                tab.focused || tab.id === active?.id
                  ? "bg-accent/60 text-foreground"
                  : "text-muted-foreground hover:bg-accent/40 hover:text-foreground"
              )}
              onClick={() => {
                void BrowserFocus(tab.id).then(() => {
                  setUrlDraft(tab.url);
                  refresh();
                });
              }}
            >
              <span className="min-w-0 flex-1 truncate">{tab.title || tab.url}</span>
              <span
                role="button"
                tabIndex={-1}
                aria-label="Close tab"
                className="shrink-0 rounded p-0.5 opacity-0 hover:bg-background group-hover:opacity-100"
                onClick={(e) => {
                  e.stopPropagation();
                  void BrowserClose(tab.id).then(() => refresh());
                }}
              >
                <X className="size-3" />
              </span>
            </button>
          ))}
        </div>
      ) : null}

      {/* Address / nav chrome inside the browser surface */}
      <form
        className="flex shrink-0 items-center gap-1 border-b border-border/50 px-2 py-2"
        onSubmit={(e) => {
          e.preventDefault();
          void openUrl(urlDraft);
        }}
      >
        <WithTooltip label="Previous tab">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-7 shrink-0 text-muted-foreground"
            disabled={activeIndex <= 0}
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
        <Input
          value={urlDraft}
          onChange={(e) => setUrlDraft(e.target.value)}
          placeholder="https://"
          className="h-8 min-w-0 flex-1 rounded-full border-border/50 bg-background/80 font-mono text-[11px]"
          spellCheck={false}
          aria-label="Browser address"
        />
        <Button
          type="submit"
          size="sm"
          variant="secondary"
          className="h-8 shrink-0 px-2 text-[11px]"
          disabled={busy || !urlDraft.trim()}
        >
          Go
        </Button>
        <WithTooltip label="Open in system browser">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-8 shrink-0"
            disabled={busy || !urlDraft.trim()}
            onClick={() => {
              void BrowserOpenExternal(urlDraft.trim()).catch((e) =>
                setError(String((e as { message?: string })?.message || e || "Could not open"))
              );
            }}
          >
            <ExternalLink className="size-3.5" />
          </Button>
        </WithTooltip>
      </form>

      {error ? (
        <div className="px-3 py-2 text-[11px] text-destructive">{error}</div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
        {tabs.length === 0 ? (
          <p className="px-1 pb-3 text-[12px] leading-snug text-muted-foreground">
            Enter a URL above to load an in-app browser window. Agents can snapshot, act, and
            annotate the same tabs.
          </p>
        ) : (
          <>
            <div className="mb-2 px-1 text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
              Open tabs
            </div>
            <ul className="mb-4 space-y-0.5">
              {tabs.map((tab) => (
                <li key={tab.id}>
                  <button
                    type="button"
                    className={cn(
                      "flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left hover:bg-accent/60",
                      tab.focused || tab.id === active?.id ? "bg-accent/50" : ""
                    )}
                    onClick={() => {
                      void BrowserFocus(tab.id).then(() => {
                        setUrlDraft(tab.url);
                        refresh();
                      });
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12.5px] font-medium leading-snug">
                        {tab.title || tab.url}
                      </div>
                      <div className="truncate font-mono text-[10.5px] text-muted-foreground">
                        {tab.url}
                      </div>
                      {tab.inApp === false ? (
                        <div className="mt-0.5 text-[10px] text-muted-foreground">System browser</div>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-background hover:text-foreground"
                      aria-label="Close tab"
                      onClick={(e) => {
                        e.stopPropagation();
                        void BrowserClose(tab.id).then(() => refresh());
                      }}
                    >
                      <X className="size-3.5" />
                    </button>
                  </button>
                </li>
              ))}
            </ul>
          </>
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
