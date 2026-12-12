import { useCallback, useEffect, useState } from "react";
import { ExternalLink, Globe, Plus, RotateCw, X } from "lucide-react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import {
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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { WithTooltip } from "@/components/ui/tooltip";
import { undockBrowserPanel } from "@/features/panels";
import { isUnbound } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { closeBrowserPanel, openBrowserPanel, toggleBrowserPanel } from "./open";
import type { BrowserHistoryEntry, BrowserTab } from "./types";

/** Top-bar browser open/control (nav chrome). Not part of the right tools panel. */
export function BrowserTopChrome() {
  const browserPanel = useUI((s) => s.browserPanel);
  const projects = useUI((s) => s.projects);
  const sessions = useUI((s) => s.sessions);
  const focusedSessionId = useUI((s) => s.focusedSessionId);
  const activeScope = useUI((s) => s.activeScope);
  const [tabsOpen, setTabsOpen] = useState(false);
  const [tabs, setTabs] = useState<BrowserTab[]>([]);
  const [history, setHistory] = useState<BrowserHistoryEntry[]>([]);
  const [urlDraft, setUrlDraft] = useState("https://");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const projectId =
    browserPanel?.projectId ||
    (() => {
      const session = sessions.find((x) => x.id === focusedSessionId);
      if (session && !isUnbound(session.projectId)) return session.projectId;
      if (activeScope && !isUnbound(activeScope) && projects.some((p) => p.id === activeScope)) {
        return activeScope;
      }
      return projects[0]?.id ?? null;
    })();

  const project = projectId ? projects.find((p) => p.id === projectId) : null;
  const open = !!browserPanel;

  const refresh = useCallback(() => {
    if (!projectId) return;
    void BrowserListTabs(projectId).then((list) => setTabs(((list as BrowserTab[]) || []).slice()));
    void BrowserHistory(12).then((list) =>
      setHistory(((list as BrowserHistoryEntry[]) || []).slice())
    );
  }, [projectId]);

  useEffect(() => {
    if (!open || !projectId) return;
    refresh();
    const off = EventsOn("browser:changed", () => refresh());
    return () => off?.();
  }, [open, projectId, refresh]);

  useEffect(() => {
    const focused = tabs.find((t) => t.focused) || tabs[tabs.length - 1];
    if (focused?.url) setUrlDraft(focused.url);
  }, [tabs]);

  const active = tabs.find((t) => t.focused) || tabs[tabs.length - 1] || null;

  const openUrl = async (raw: string) => {
    if (!projectId) return;
    const url = raw.trim();
    if (!url) return;
    setBusy(true);
    setError(null);
    try {
      if (!browserPanel) openBrowserPanel(projectId);
      if (active) {
        await BrowserNavigate(active.id, url);
      } else {
        await BrowserOpen(projectId, url, true);
      }
      refresh();
    } catch (e) {
      setError(String((e as { message?: string })?.message || e || "Could not open"));
    } finally {
      setBusy(false);
    }
  };

  const newTab = async () => {
    if (!projectId) return;
    setBusy(true);
    setError(null);
    try {
      if (!browserPanel) openBrowserPanel(projectId);
      await BrowserOpen(projectId, urlDraft.trim() || "https://example.com", true);
      refresh();
      setTabsOpen(true);
    } catch (e) {
      setError(String((e as { message?: string })?.message || e || "Could not open"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={cn(
        "flex min-w-0 shrink items-center gap-1 titlebar-no-drag",
        open && "min-w-[14rem] max-w-[min(42rem,52vw)] flex-1"
      )}
    >
      <WithTooltip label={open ? "Hide browser" : "Show browser"}>
        <Button
          size="icon"
          variant="ghost"
          className={cn(
            "size-7 shrink-0 text-muted-foreground",
            open && "bg-accent/60 text-foreground"
          )}
          aria-pressed={open}
          aria-label={open ? "Hide browser" : "Show browser"}
          disabled={!projectId}
          onClick={() => {
            if (!projectId) return;
            toggleBrowserPanel(projectId);
            if (!open) setTabsOpen(true);
          }}
        >
          <Globe className="size-3.5" />
        </Button>
      </WithTooltip>

      {open ? (
        <>
          <form
            className="flex min-w-0 flex-1 items-center gap-1"
            onSubmit={(e) => {
              e.preventDefault();
              void openUrl(urlDraft);
            }}
          >
            <Input
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              placeholder="https://"
              className="h-7 min-w-[8rem] flex-1 border-border/50 bg-background/80 font-mono text-[11px]"
              spellCheck={false}
              aria-label="Browser address"
            />
            <Button
              type="submit"
              size="sm"
              variant="secondary"
              className="h-7 shrink-0 px-2 text-[11px]"
              disabled={busy || !urlDraft.trim()}
            >
              Go
            </Button>
          </form>

          <WithTooltip label="Reload page">
            <Button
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

          <WithTooltip label="New tab">
            <Button
              size="icon"
              variant="ghost"
              className="size-7 shrink-0 text-muted-foreground"
              disabled={busy}
              onClick={() => void newTab()}
            >
              <Plus className="size-3.5" />
            </Button>
          </WithTooltip>

          <WithTooltip label="Open in system browser">
            <Button
              size="icon"
              variant="ghost"
              className="size-7 shrink-0 text-muted-foreground"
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

          <Popover open={tabsOpen} onOpenChange={setTabsOpen}>
            <PopoverTrigger asChild>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 shrink-0 px-1.5 text-[11px] text-muted-foreground"
                aria-label="Browser tabs"
              >
                {tabs.length > 0 ? `${tabs.length}` : "Tabs"}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[22rem] p-0" sideOffset={6}>
              <div className="flex h-9 items-center gap-1 border-b border-border/50 px-2">
                <Globe className="size-3.5 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1 truncate text-[12px] font-medium">
                  Browser{project?.name ? ` · ${project.name}` : ""}
                </div>
                <WithTooltip label="Open in window">
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-7 text-muted-foreground"
                    onClick={() => {
                      setTabsOpen(false);
                      void undockBrowserPanel();
                    }}
                  >
                    <ExternalLink className="size-3.5" />
                  </Button>
                </WithTooltip>
                <WithTooltip label="Close browser">
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-7 text-muted-foreground"
                    onClick={() => {
                      setTabsOpen(false);
                      closeBrowserPanel();
                    }}
                  >
                    <X className="size-3.5" />
                  </Button>
                </WithTooltip>
              </div>

              {error ? (
                <div className="px-3 py-2 text-[11px] text-destructive">{error}</div>
              ) : null}

              <div className="max-h-[min(50vh,22rem)] overflow-y-auto px-2 py-2">
                <div className="mb-2 px-1 text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
                  Tabs
                </div>
                {tabs.length === 0 ? (
                  <p className="px-1 pb-3 text-[12px] leading-snug text-muted-foreground">
                    Open a URL from the top bar to load an in-app browser window.
                  </p>
                ) : (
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
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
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
            </PopoverContent>
          </Popover>
        </>
      ) : null}
    </div>
  );
}
