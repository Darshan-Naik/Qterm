import { useEffect, useMemo, useState } from "react";
import { Command } from "cmdk";
import { Copy, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { SearchCommand } from "@/components/ui/search-command";
import { uiStore, useUI, leaf, listLeaves, findLeafBySession, openTabInPane, type SessionInfo } from "@/store/ui";
import { AgentIcon, agentLabel } from "@/features/sidebar/AgentIcon";
import { cn } from "@/lib/utils";
import {
  ActiveAgentBinds,
  AddProject,
  DeleteAgentHistory,
  ListAgentCLIs,
  ListAgentSessions,
  ResumeAgentSession,
  SaveLayout,
  SetFocusedSession,
} from "../../../wailsjs/go/main/App";
import { currentScope, focusSession } from "@/lib/sessions";
import { confirm } from "@/lib/confirm";
import { errorMessage } from "@/lib/errorMessage";
import { findProjectForCwd, historyProjectLabel } from "./historyLabel";
import { HistoryHitAction } from "./HistoryHitAction";

/** How often the list is re-read while the palette is open. */
const HISTORY_REFRESH_MS = 15_000;

/** The last unfiltered list, so the palette opens on it rather than empty. */
let lastHits: AgentHit[] = [];

type AgentHit = {
  id: string;
  cli: string;
  cliName: string;
  title: string;
  cwd?: string;
  preview?: string;
  updatedAt: number;
  match?: string;
};

type CLIGroup = {
  cli: string;
  cliName: string;
  sessions: AgentHit[];
};

export function AgentSessions() {
  const open = useUI((s) => s.agentSessionsOpen);
  const projects = useUI((s) => s.projects);
  const [q, setQ] = useState("");
  const [cliFilter, setCliFilter] = useState("");
  const [hits, setHits] = useState<AgentHit[]>(() => lastHits);
  const [refreshTick, setRefreshTick] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [installedCLIs, setInstalledCLIs] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // What the rows on screen were found by.
  const [shownFor, setShownFor] = useState("");
  const [pending, setPending] = useState<AgentHit | null>(null);
  const [resuming, setResuming] = useState(false);
  /** agent conversation id → live Qterm terminal id */
  const [activeBinds, setActiveBinds] = useState<Record<string, string>>({});

  const refreshBinds = async () => {
    try {
      const binds = ((await ActiveAgentBinds()) as Record<string, string>) || {};
      setActiveBinds(binds);
    } catch {
      setActiveBinds({});
    }
  };

  useEffect(() => {
    if (!open) {
      setQ("");
      setShownFor("");
      setError("");
      setCliFilter("");
      setHits(lastHits);
      setPending(null);
      setResuming(false);
      setActiveBinds({});
      return;
    }
    void refreshBinds();
    void (async () => {
      try {
        const list = ((await ListAgentCLIs()) as Array<{ id: string; installed?: boolean; available?: boolean }>) || [];
        // Only connected CLIs — disconnect in settings to hide from this palette.
        setInstalledCLIs(list.filter((c) => c.installed).map((c) => c.id));
      } catch {
        setInstalledCLIs([]);
      }
    })();
  }, [open]);

  useEffect(() => {
    if (!open || pending) return;
    let cancelled = false;
    setLoading(true);
    const query = q.trim();
    // Longer queries also read whole conversations, so they wait a little more.
    const delay = !query ? 0 : query.length >= 3 ? 250 : 120;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const [list] = await Promise.all([
            ListAgentSessions(query, cliFilter) as Promise<AgentHit[]>,
            refreshBinds(),
          ]);
          if (cancelled) return;
          setHits(list || []);
          setShownFor(query);
          setError("");
          if (!query && !cliFilter) lastHits = list || [];
        } catch (e) {
          if (!cancelled) {
            setHits([]);
            setError(errorMessage(e, "Try again."));
          }
        } finally {
          if (!cancelled) {
            setLoading(false);
            setRefreshing(false);
          }
        }
      })();
    }, delay);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, q, cliFilter, pending, refreshTick]);

  // Kept current while open: a session started meanwhile shows up.
  useEffect(() => {
    if (!open || pending) return;
    const id = window.setInterval(() => setRefreshTick((n) => n + 1), HISTORY_REFRESH_MS);
    return () => window.clearInterval(id);
  }, [open, pending]);

  const refreshNow = () => {
    setRefreshing(true);
    setRefreshTick((n) => n + 1);
  };

  const deleteHistory = async (hit: AgentHit) => {
    const ok = await confirm({
      title: "Delete this session's history?",
      description: hit.title,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    try {
      await DeleteAgentHistory(hit.cli, hit.id);
      setHits((prev) => prev.filter((h) => !(h.cli === hit.cli && h.id === hit.id)));
      lastHits = lastHits.filter((h) => !(h.cli === hit.cli && h.id === hit.id));
      toast.message("Session history deleted");
    } catch (e) {
      toast.error(errorMessage(e, "Could not delete the session history"));
    }
  };

  const copyId = (hit: AgentHit) => {
    void navigator.clipboard?.writeText(hit.id).then(
      () => toast.message("Session ID copied"),
      () => toast.error("Could not copy session ID")
    );
  };

  const groups = useMemo(() => {
    const byCLI = new Map<string, CLIGroup>();
    for (const h of hits) {
      let g = byCLI.get(h.cli);
      if (!g) {
        g = { cli: h.cli, cliName: h.cliName || agentLabel(h.cli), sessions: [] };
        byCLI.set(h.cli, g);
      }
      g.sessions.push(h);
    }
    return [...byCLI.values()];
  }, [hits]);

  const close = () => {
    setPending(null);
    uiStore.set({ agentSessionsOpen: false });
  };

  const focusOpen = async (terminalId: string, cli: string) => {
    close();
    const st = uiStore.get();
    // A chat may have moved on to another agent since this part of it.
    if (!st.sessions.find((s) => s.id === terminalId)?.agentCli) {
      uiStore.set({ sessionAgents: { ...st.sessionAgents, [terminalId]: cli } });
    }
    await focusSession(terminalId);
  };

  const openResumed = async (hit: AgentHit, projectId: string) => {
    setResuming(true);
    try {
      const sess = await ResumeAgentSession(hit.cli, hit.id, projectId);
      const alreadyOpen = uiStore.get().sessions.some((s) => s.id === sess.id);
      if (alreadyOpen) {
        await focusOpen(sess.id, hit.cli);
        return;
      }
      const info: SessionInfo = {
        id: sess.id,
        name: sess.name,
        projectId: sess.projectId || "",
        cwd: sess.cwd,
        pinned: sess.pinned,
        kind: sess.kind,
        view: sess.view as SessionInfo["view"],
        adapterId: sess.adapterId,
        agentCli: sess.agentCli,
      };
      const state = uiStore.get();
      const sessions = [...state.sessions.filter((s) => s.id !== info.id), info];
      const layoutScope = currentScope();
      let tree = state.splitTree;
      const paneId = state.focusedPaneId || listLeaves(tree)[0]?.id;
      if (tree && paneId) {
        tree = openTabInPane(tree, paneId, info.id);
      } else {
        tree = leaf(info.id);
      }
      const shown = findLeafBySession(tree, info.id);
      uiStore.set({
        sessions,
        splitTree: tree,
        focusedPaneId: shown?.id ?? paneId ?? null,
        focusedSessionId: info.id,
        sessionAgents: { ...state.sessionAgents, [info.id]: sess.agentCli || hit.cli },
      });
      void SetFocusedSession(info.id);
      await SaveLayout(layoutScope, tree as any);
      close();
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not resume session"));
    } finally {
      setResuming(false);
    }
  };

  const openTerminalId = (hit: AgentHit) => {
    const id = activeBinds[hit.id];
    if (!id) return "";
    return uiStore.get().sessions.some((s) => s.id === id) ? id : "";
  };

  const selectHit = (hit: AgentHit) => {
    const openId = openTerminalId(hit);
    if (openId) {
      void focusOpen(openId, hit.cli);
      return;
    }
    const project = findProjectForCwd(hit.cwd, projects);
    if (project) {
      void openResumed(hit, project.id);
      return;
    }
    if (!hit.cwd?.trim()) {
      void openResumed(hit, "");
      return;
    }
    // Known folder on disk, but not in the sidebar yet — ask.
    setPending(hit);
  };

  const addProjectAndResume = async () => {
    if (!pending?.cwd) return;
    try {
      const p = await AddProject(pending.cwd, "");
      uiStore.set({
        projects: [...uiStore.get().projects, p],
      });
      await openResumed(pending, p.id);
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not add project"));
    }
  };

  /** A folder outside every project, by its last two parts. */
  const looseFolder = (cwd?: string) => {
    if (!cwd || findProjectForCwd(cwd, projects)) return "";
    return cwd.split("/").filter(Boolean).slice(-2).join("/") || cwd;
  };

  const subtitleLeft = (item: AgentHit) => {
    const bits: string[] = [];
    if (item.match === "body") bits.push("in prompts");
    if (item.match === "conversation") bits.push("in conversation");
    const folder = looseFolder(item.cwd);
    if (folder) bits.push(folder);
    const preview = distinctPreview(item.title, item.preview);
    if (preview) bits.push(preview);
    return bits.join(" · ");
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) setPending(null);
        uiStore.set({
          agentSessionsOpen: v,
          paletteOpen: v ? false : uiStore.get().paletteOpen,
          quickOpen: v ? false : uiStore.get().quickOpen,
        });
      }}
    >
      <DialogContent
        position="top"
        size="lg"
        showClose={false}
        aria-describedby={undefined}
        // Set, or the box grows and shrinks as results land.
        className={pending ? undefined : "h-[min(60vh,560px)]"}
        onEscapeKeyDown={(e) => {
          if (!q || pending) return;
          e.preventDefault();
          setQ("");
        }}
      >
        {pending ? (
          <div className="flex flex-col gap-4 p-5">
            <DialogHeader className="border-0 p-0">
              <DialogTitle>Open where?</DialogTitle>
              <DialogDescription>
                This session lived in{" "}
                <span className="break-all font-medium text-foreground">{pending.cwd}</span>, which
                isn’t in your project list yet.
              </DialogDescription>
            </DialogHeader>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                void addProjectAndResume();
              }}
            >
              <Button
                type="button"
                variant="ghost"
                disabled={resuming}
                onClick={() => setPending(null)}
              >
                Back
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="flex-1"
                disabled={resuming}
                onClick={() => void openResumed(pending, "")}
              >
                Open here
              </Button>
              <Button type="submit" className="flex-1" disabled={resuming} autoFocus>
                Add project and open
              </Button>
            </form>
          </div>
        ) : (
          <>
          <DialogTitle className="sr-only">Resume agent session</DialogTitle>
          <SearchCommand
            className="flex h-full min-h-0 flex-col overflow-hidden bg-popover"
            label="Agent sessions"
          >
            <div className="flex shrink-0 items-center gap-1 pr-2">
              <Command.Input
                value={q}
                onValueChange={setQ}
                placeholder="Search conversations, e.g. a PR link, error message, or filename"
                className="h-11 min-w-0 flex-1 bg-transparent px-4 text-sm outline-none placeholder:text-muted-foreground"
              />
              <button
                type="button"
                aria-label="Refresh history"
                title="Refresh"
                disabled={refreshing}
                onClick={refreshNow}
                className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-hover hover:text-foreground disabled:opacity-60"
              >
                <RefreshCw className={cn("size-3.5", refreshing && "animate-spin")} />
              </button>
            </div>
            {installedCLIs.length > 0 ? (
              <div className="mx-3 flex shrink-0 flex-wrap gap-1 pb-2">
                <FilterChip active={!cliFilter} label="All" onClick={() => setCliFilter("")} />
                {installedCLIs.map((id) => (
                  <FilterChip
                    key={id}
                    active={cliFilter === id}
                    label={agentLabel(id)}
                    onClick={() => setCliFilter(cliFilter === id ? "" : id)}
                  />
                ))}
              </div>
            ) : null}
            <div className="mx-3 h-px shrink-0 bg-secondary" />
            {error ? <p className="px-4 pt-3 text-xs text-destructive">Couldn’t read the history. {error}</p> : null}
            <Command.List className="min-h-0 flex-1 overflow-auto p-2">
              {error ? null : (
                <Command.Empty className="px-2 py-6 text-center text-sm text-muted-foreground [overflow-wrap:anywhere]">
                  {loading
                    ? q.trim()
                      ? "Searching conversations…"
                      : "Reading history…"
                    : shownFor
                      ? `No sessions contain “${shownFor}”`
                      : "No past sessions yet"}
                </Command.Empty>
              )}

              {groups.map((group) => (
                <Command.Group
                  key={group.cli}
                  heading={group.cliName}
                  className={cn(
                    "relative mt-1 first:mt-0",
                    "[&_[cmdk-group-heading]]:pointer-events-none",
                    "[&_[cmdk-group-heading]]:px-2.5",
                    "[&_[cmdk-group-heading]]:pb-1",
                    "[&_[cmdk-group-heading]]:pt-2",
                    "[&_[cmdk-group-heading]]:text-meta",
                    "[&_[cmdk-group-heading]]:font-medium",
                    "[&_[cmdk-group-heading]]:uppercase",
                    "[&_[cmdk-group-heading]]:tracking-[0.08em]",
                    "[&_[cmdk-group-heading]]:text-muted-foreground/70"
                  )}
                >
                  {group.sessions.map((item) => {
                    const left = subtitleLeft(item);
                    const age = formatSessionAge(item.updatedAt);
                    const openId = openTerminalId(item);
                    const project = historyProjectLabel(item.cwd, projects);
                    return (
                      <Command.Item
                        key={`${item.cli}:${item.id}`}
                        value={`${item.title} ${item.cwd} ${item.preview} ${item.id}`}
                        onSelect={() => selectHit(item)}
                        className={cn(
                          "group/hist my-0.5 flex cursor-pointer items-start gap-2.5 rounded-md px-2.5 py-2.5 text-sm text-foreground aria-selected:bg-accent",
                          openId && "bg-primary/10 aria-selected:bg-primary/15"
                        )}
                      >
                        <AgentIcon agent={item.cli} className="mt-0.5" />
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-2">
                            <span className="min-w-0 flex-1 truncate">{item.title}</span>
                            {openId ? (
                              <span className="shrink-0 rounded-md bg-primary px-1.5 py-0.5 text-micro font-semibold uppercase tracking-wide text-primary-foreground">
                                Open
                              </span>
                            ) : null}
                          </span>
                          {project || left || age ? (
                            <span className="mt-0.5 flex items-baseline gap-3 text-meta text-muted-foreground">
                              <span className="flex min-w-0 flex-1 items-baseline gap-1.5">
                                {project ? (
                                  <span className="flex max-w-[45%] shrink-0 items-center gap-1" title={project.name}>
                                    <span
                                      aria-hidden
                                      className="size-1.5 shrink-0 self-center rounded-full"
                                      style={{ backgroundColor: project.color }}
                                    />
                                    <span className="truncate text-foreground/75">{project.name}</span>
                                  </span>
                                ) : null}
                                {project && left ? <span className="shrink-0">·</span> : null}
                                <span className="min-w-0 truncate">{left}</span>
                              </span>
                              {age ? <span className="shrink-0 tabular-nums group-hover/hist:hidden pointer-coarse:hidden">{age}</span> : null}
                            </span>
                          ) : null}
                        </span>
                        <span className="invisible flex shrink-0 items-center gap-0.5 self-center group-hover/hist:visible group-aria-selected/hist:visible pointer-coarse:visible">
                          <HistoryHitAction label="Copy session ID" onClick={() => copyId(item)}>
                            <Copy className="size-3.5" />
                          </HistoryHitAction>
                          {openId ? null : (
                            <HistoryHitAction
                              label="Delete history"
                              destructive
                              onClick={() => void deleteHistory(item)}
                            >
                              <Trash2 className="size-3.5" />
                            </HistoryHitAction>
                          )}
                        </span>
                      </Command.Item>
                    );
                  })}
                </Command.Group>
              ))}
            </Command.List>
          </SearchCommand>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function FilterChip({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-md px-2 py-0.5 text-meta transition-colors",
        active
          ? "bg-accent text-accent-foreground"
          : "text-muted-foreground hover:bg-hover hover:text-foreground"
      )}
    >
      {label}
    </button>
  );
}


/** Relative age from unix ms — keeps “how old” without stuffing dates into titles. */
function formatSessionAge(ms?: number): string {
  if (!ms || ms <= 0) return "";
  const diff = Date.now() - ms;
  if (diff < 0) return "just now";
  const sec = Math.round(diff / 1000);
  if (sec < 45) return "just now";
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.round(hr / 24);
  if (day < 14) return `${day}d ago`;
  return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function distinctPreview(title?: string, preview?: string): string {
  const t = (title || "").trim();
  const p = (preview || "").trim();
  if (!p || !t) return p;
  if (p === t) return "";
  if (p.startsWith(t) || t.startsWith(p)) return "";
  return p;
}
