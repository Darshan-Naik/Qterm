import { useEffect, useMemo, useRef, useState } from "react";
import { Command } from "cmdk";
import { GitBranch, Search, TerminalSquare } from "lucide-react";
import { ProjectDot } from "@/components/project";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { MatchText } from "@/components/ui/match-text";
import { SearchCommand } from "@/components/ui/search-command";
import { asWorktrees } from "@/features/git/types";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { checkoutId, checkoutInFront, pickedCheckout } from "@/lib/checkout";
import { basename, fuzzySearch, type FuzzyKey } from "@/lib/fuzzy";
import { goToProject, goToWorktree } from "@/lib/goToProject";
import { projectAccent } from "@/lib/projectColors";
import { focusSession, isUnbound } from "@/lib/sessions";
import { isPanelTerminal } from "@/lib/terminalDrawerState";
import { cn } from "@/lib/utils";
import { useProjectWorktrees } from "@/queries";
import { uiStore, useUI, type ProjectInfo, type SessionInfo } from "@/store/ui";

const MAX_RESULTS = 50;
const ACTIVE_PROJECT_BOOST = 0.02;

/** A project, or one of its worktrees. */
type PlaceEntry = {
  /** lib/checkout. */
  id: string;
  project: ProjectInfo;
  worktree?: { path: string; name: string };
};

const PLACE_KEYS: readonly FuzzyKey<PlaceEntry>[] = [
  { text: (e) => e.worktree?.name ?? e.project.name },
  { text: (e) => e.worktree?.path ?? e.project.path, weight: 0.6 },
  { text: (e) => (e.worktree ? e.project.name : ""), weight: 0.5 },
];

type SessionEntry = {
  session: SessionInfo;
  project: ProjectInfo | null;
};

const SESSION_KEYS: readonly FuzzyKey<SessionEntry>[] = [
  { text: (e) => e.session.name },
  { text: (e) => e.project?.name ?? "", weight: 0.4 },
];

const itemClass =
  "flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] aria-selected:bg-accent";

/**
 * ⌘O: switch between projects and their worktrees by name or path; prefix `#` (or open via session
 * picker) to search sessions across all projects with an active-project boost.
 */
export function ProjectPicker() {
  const open = useUI((s) => s.projectPickerOpen);
  const initialQuery = useUI((s) => s.projectPickerInitialQuery);
  const projects = useUI((s) => s.projects);
  const sessions = useUI((s) => s.sessions);
  const sessionAgents = useUI((s) => s.sessionAgents);
  const activeScope = useUI((s) => s.activeScope);
  const focusedSessionId = useUI((s) => s.focusedSessionId);
  const [q, setQ] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const activeProjectId = useMemo(() => {
    const focused = sessions.find((s) => s.id === focusedSessionId);
    if (focused && !isUnbound(focused.projectId)) return focused.projectId;
    if (activeScope && !isUnbound(activeScope)) return activeScope;
    return null;
  }, [sessions, focusedSessionId, activeScope]);

  useEffect(() => {
    if (!open) return;
    setQ(initialQuery);
    const raf = requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      const len = initialQuery.length;
      el.setSelectionRange(len, len);
    });
    return () => cancelAnimationFrame(raf);
  }, [open, initialQuery]);

  const isSessionMode = q.trimStart().startsWith("#");
  const sessionQuery = isSessionMode ? q.trimStart().slice(1) : "";

  const projectById = useMemo(() => {
    const map = new Map<string, ProjectInfo>();
    for (const p of projects) map.set(p.id, p);
    return map;
  }, [projects]);

  const { data: worktrees } = useProjectWorktrees(open);
  const places = useMemo<PlaceEntry[]>(
    () =>
      projects.flatMap((project) => [
        { id: project.id, project },
        ...asWorktrees(worktrees?.[project.id]).map((w) => ({
          id: checkoutId(project.id, w.path),
          project,
          worktree: { path: w.path, name: w.branch && w.branch !== "HEAD" ? w.branch : basename(w.path) },
        })),
      ]),
    [projects, worktrees],
  );
  const front = useUI((s) => checkoutInFront(s) ?? pickedCheckout(s));

  const placeHits = useMemo(() => {
    if (isSessionMode) return [];
    return fuzzySearch(q, places, { keys: PLACE_KEYS, limit: MAX_RESULTS });
  }, [isSessionMode, q, places]);

  const sessionEntries = useMemo<SessionEntry[]>(
    () =>
      sessions
        .filter((session) => !isPanelTerminal(session) && !session.background)
        .map((session) => ({
          session,
          project: !isUnbound(session.projectId) ? projectById.get(session.projectId) ?? null : null,
        })),
    [sessions, projectById],
  );

  const sessionHits = useMemo(() => {
    if (!isSessionMode) return [];
    if (!sessionQuery.trim()) {
      const sorted = [...sessionEntries].sort((a, b) => {
        const aHere = a.session.projectId === activeProjectId ? 0 : 1;
        const bHere = b.session.projectId === activeProjectId ? 0 : 1;
        if (aHere !== bHere) return aHere - bHere;
        const aTime = a.session.createdAt ? Date.parse(a.session.createdAt) : 0;
        const bTime = b.session.createdAt ? Date.parse(b.session.createdAt) : 0;
        return bTime - aTime;
      });
      return sorted.slice(0, MAX_RESULTS).map((item) => ({
        item,
        score: 0,
        indexes: [] as readonly (readonly number[])[],
      }));
    }
    return fuzzySearch(sessionQuery, sessionEntries, {
      keys: SESSION_KEYS,
      limit: MAX_RESULTS,
      boost: (entry) => (entry.session.projectId === activeProjectId ? ACTIVE_PROJECT_BOOST : 0),
    });
  }, [isSessionMode, sessionQuery, sessionEntries, activeProjectId]);

  const close = () => uiStore.set({ projectPickerOpen: false });

  const selectPlace = ({ project, worktree }: PlaceEntry) => {
    close();
    void (worktree ? goToWorktree(project.id, worktree.path) : goToProject(project.id));
  };

  const selectSession = (entry: SessionEntry) => {
    close();
    void focusSession(entry.session.id);
  };

  const total = isSessionMode ? sessionEntries.length : places.length;
  const visible = isSessionMode ? sessionHits.length : placeHits.length;
  const status = `${visible}${total > visible ? `/${total}` : ""}`;

  return (
    <Dialog
      open={open}
      onOpenChange={(v) =>
        uiStore.set({
          projectPickerOpen: v,
          ...(v ? { paletteOpen: false, quickOpen: false } : {}),
        })
      }
    >
      <DialogContent
        position="top"
        size="lg"
        showClose={false}
        className="flex flex-col overflow-hidden rounded-lg p-0 shadow-xl"
        aria-describedby={undefined}
      >
        <DialogTitle className="sr-only">
          {isSessionMode ? "Switch session" : "Switch project"}
        </DialogTitle>
        <SearchCommand
          className="flex min-h-0 max-h-full flex-col overflow-hidden bg-popover"
          label={isSessionMode ? "Switch session" : "Switch project"}
        >
          <div className="flex shrink-0 items-center gap-2 pl-3.5 pr-3">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <Command.Input
              ref={inputRef}
              value={q}
              onValueChange={setQ}
              placeholder={
                isSessionMode
                  ? "Search sessions across all projects…"
                  : "Switch project or worktree, or # for sessions"
              }
              className="h-11 min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground"
            />
            <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground/70">{status}</span>
          </div>
          <div className="mx-3 h-px shrink-0 bg-secondary" />
          <Command.List className="min-h-0 max-h-[50vh] flex-1 overflow-auto p-2">
            {isSessionMode ? (
              sessionHits.length === 0 ? (
                <div className="px-2 py-6 text-center text-[13px] text-muted-foreground">
                  {sessions.length === 0 ? "No sessions yet" : "No matching sessions"}
                </div>
              ) : (
                sessionHits.map(({ item, indexes }) => {
                  const agent = sessionAgents[item.session.id] || "";
                  const current = item.session.id === focusedSessionId;
                  return (
                    <Command.Item
                      key={item.session.id}
                      value={`session:${item.session.id}`}
                      onSelect={() => selectSession(item)}
                      className={itemClass}
                    >
                      {agent ? (
                        <AgentIcon agent={agent} />
                      ) : (
                        <TerminalSquare className="size-3.5 shrink-0 text-muted-foreground" />
                      )}
                      <ProjectDot color={item.project?.color} className="size-2" />
                      <span className="min-w-0 truncate">
                        <MatchText text={item.session.name} indexes={indexes[0]} />
                      </span>
                      {current ? (
                        <span className="shrink-0 text-[10px] text-muted-foreground">current</span>
                      ) : null}
                      <span className="ml-auto shrink-0 truncate pl-3 text-[11px] text-muted-foreground">
                        {item.project ? (
                          <MatchText text={item.project.name} indexes={indexes[1]} />
                        ) : (
                          "Home"
                        )}
                      </span>
                    </Command.Item>
                  );
                })
              )
            ) : placeHits.length === 0 ? (
              <div className="px-2 py-6 text-center text-[13px] text-muted-foreground">
                {projects.length === 0 ? "No projects yet" : "No matching projects"}
              </div>
            ) : (
              placeHits.map(({ item: place, indexes }) => {
                const { project, worktree } = place;
                const current = place.id === front;
                return (
                  <Command.Item
                    key={place.id}
                    value={`project:${place.id}`}
                    onSelect={() => selectPlace(place)}
                    className={itemClass}
                  >
                    {worktree ? (
                      <GitBranch
                        aria-hidden
                        className="size-3.5 shrink-0"
                        style={{ color: projectAccent(project.color) }}
                      />
                    ) : (
                      <span className="flex size-3.5 shrink-0 items-center justify-center">
                        <ProjectDot color={project.color} className="size-2.5" />
                      </span>
                    )}
                    <span className={cn("truncate", current && "font-medium")}>
                      <MatchText text={worktree?.name ?? project.name} indexes={indexes[0]} />
                    </span>
                    {worktree ? (
                      <span className="shrink-0 text-[11px] text-muted-foreground">
                        <MatchText text={project.name} indexes={indexes[2]} />
                      </span>
                    ) : null}
                    {current ? (
                      <span className="shrink-0 text-[10px] text-muted-foreground">current</span>
                    ) : null}
                    <span className="ml-auto truncate pl-3 text-[11px] text-muted-foreground">
                      <MatchText text={worktree?.path ?? project.path} indexes={indexes[1]} />
                    </span>
                  </Command.Item>
                );
              })
            )}
          </Command.List>
        </SearchCommand>
      </DialogContent>
    </Dialog>
  );
}
