import { useMemo, useState } from "react";
import { GitBranch, TerminalSquare } from "lucide-react";
import { PaletteEmpty, PaletteShell, type PaletteHint } from "@/components/palette";
import { ProjectDot } from "@/components/project";
import { MatchText } from "@/components/ui/match-text";
import { RelativeTime } from "@/components/ui/relative-time";
import { asWorktrees } from "@/features/git/types";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { formatAge } from "@/features/sidebar/sidebarStatus";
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
const NO_TIMES: Record<string, number> = {};

const PROJECT_HINTS: readonly PaletteHint[] = [
  { keys: "↑↓", label: "Navigate" },
  { keys: "↵", label: "Switch" },
  { keys: "#", label: "Sessions" },
  { keys: "Esc", label: "Close" },
];

const SESSION_HINTS: readonly PaletteHint[] = [
  { keys: "↑↓", label: "Navigate" },
  { keys: "↵", label: "Switch" },
  { keys: "Esc", label: "Close" },
];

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
  /** When it was last active, or 0. */
  at: number;
};

const SESSION_KEYS: readonly FuzzyKey<SessionEntry>[] = [
  { text: (e) => e.session.name },
  { text: (e) => e.project?.name ?? "", weight: 0.4 },
];

const rowClass = (active: boolean) =>
  cn(
    "flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors",
    active ? "bg-accent text-accent-foreground" : "text-foreground/90 hover:bg-hover",
  );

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
  // Nothing follows the times while it is closed.
  const activityAt = useUI((s) => (s.projectPickerOpen ? s.sessionActivityAt : NO_TIMES));
  const [q, setQ] = useState("");

  const activeProjectId = useMemo(() => {
    const focused = sessions.find((s) => s.id === focusedSessionId);
    if (focused && !isUnbound(focused.projectId)) return focused.projectId;
    if (activeScope && !isUnbound(activeScope)) return activeScope;
    return null;
  }, [sessions, focusedSessionId, activeScope]);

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
          at: activityAt[session.id] || Date.parse(session.createdAt ?? "") || 0,
        })),
    [sessions, projectById, activityAt],
  );

  const sessionHits = useMemo(() => {
    if (!isSessionMode) return [];
    if (!sessionQuery.trim()) {
      const sorted = [...sessionEntries].sort((a, b) => {
        const aHere = a.session.projectId === activeProjectId ? 0 : 1;
        const bHere = b.session.projectId === activeProjectId ? 0 : 1;
        if (aHere !== bHere) return aHere - bHere;
        return b.at - a.at;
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
    <PaletteShell
      open={open}
      size="lg"
      initialQuery={initialQuery}
      onOpenChange={(v) =>
        uiStore.set({
          projectPickerOpen: v,
          ...(v ? { paletteOpen: false, quickOpen: false } : {}),
        })
      }
      label={isSessionMode ? "Switch session" : "Switch project"}
      query={q}
      onQueryChange={setQ}
      placeholder={
        isSessionMode
          ? "Search sessions across all projects"
          : "Switch project or worktree, or # for sessions"
      }
      status={status}
      itemCount={visible}
      hints={isSessionMode ? SESSION_HINTS : PROJECT_HINTS}
      onSubmit={(index) => {
        if (isSessionMode) {
          const hit = sessionHits[index];
          if (hit) selectSession(hit.item);
        } else {
          const hit = placeHits[index];
          if (hit) selectPlace(hit.item);
        }
      }}
    >
      {({ activeIndex, setActiveIndex, optionId }) =>
        isSessionMode ? (
          sessionHits.length === 0 ? (
            <PaletteEmpty>{sessions.length === 0 ? "No sessions yet" : "No matching sessions"}</PaletteEmpty>
          ) : (
            sessionHits.map(({ item, indexes }, index) => {
              const agent = sessionAgents[item.session.id] || "";
              const current = item.session.id === focusedSessionId;
              const active = index === activeIndex;
              return (
                <button
                  key={item.session.id}
                  id={optionId(index)}
                  type="button"
                  role="option"
                  aria-selected={active}
                  tabIndex={-1}
                  data-palette-index={index}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => selectSession(item)}
                  className={rowClass(active)}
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
                    <span className="shrink-0 text-micro text-muted-foreground">current</span>
                  ) : null}
                  <span className="ml-auto shrink-0 truncate pl-3 text-meta text-muted-foreground">
                    {item.project ? (
                      <MatchText text={item.project.name} indexes={indexes[1]} />
                    ) : (
                      "Home"
                    )}
                  </span>
                  {item.at ? (
                    <RelativeTime
                      at={item.at}
                      format={formatAge}
                      className="min-w-7 shrink-0 text-right text-meta tabular-nums text-muted-foreground"
                    />
                  ) : null}
                </button>
              );
            })
          )
        ) : placeHits.length === 0 ? (
          <PaletteEmpty>{projects.length === 0 ? "No projects yet" : "No matching projects"}</PaletteEmpty>
        ) : (
          placeHits.map(({ item: place, indexes }, index) => {
            const { project, worktree } = place;
            const current = place.id === front;
            const active = index === activeIndex;
            return (
              <button
                key={place.id}
                id={optionId(index)}
                type="button"
                role="option"
                aria-selected={active}
                tabIndex={-1}
                data-palette-index={index}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => selectPlace(place)}
                className={rowClass(active)}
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
                  <span className="shrink-0 text-meta text-muted-foreground">
                    <MatchText text={project.name} indexes={indexes[2]} />
                  </span>
                ) : null}
                {current ? (
                  <span className="shrink-0 text-micro text-muted-foreground">current</span>
                ) : null}
                <span className="ml-auto truncate pl-3 text-meta text-muted-foreground">
                  <MatchText text={worktree?.path ?? project.path} indexes={indexes[1]} />
                </span>
              </button>
            );
          })
        )
      }
    </PaletteShell>
  );
}
