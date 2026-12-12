import { useMemo } from "react";
import { BarChart3, Bot, Clock, Command, FolderPlus, History, Layers, Settings } from "lucide-react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { isUnbound } from "@/lib/sessions";
import { addProjectFolder } from "@/lib/menuActions";
import { collectSessionIds, openSettings, uiStore, useUI } from "@/store/ui";
import { BotsSection } from "@/features/bots";
import { openNewBot } from "@/features/bots/BotsSection";
import { openNewAutomation } from "@/features/automations";
import {
  TeamDialogs,
  TeamRow,
  collectTeamSessionIds,
  useTeamsData,
} from "@/features/teams";
import { SessionLocksProvider } from "./SessionLocks";
import { SessionRow } from "./SessionRow";
import { ProjectsSection } from "./ProjectsSection";
import { SidebarSessionNav } from "./SidebarSessionNav";
import { ThemeContextSubmenu } from "./ThemeContextSubmenu";
import { useReportSidebarHit, useSidebarAnyHit, useSidebarQuery } from "./SidebarFilter";
import { sessionMatchesQuery, textMatchesQuery } from "./sidebarQuery";

/** Calm left hierarchy: bots, unbound sessions/teams, projects (each owning its teams and sessions). */
export function SessionsSidebarBody() {
  const sessions = useUI((s) => s.sessions);
  const { teams, roles, clis } = useTeamsData();
  // Primitive signature so split-pane ratio drags don't re-render the sidebar at 60fps.
  const layoutKey = useUI((s) => collectSessionIds(s.splitTree).join("\0"));

  const query = useSidebarQuery();
  const anyHit = useSidebarAnyHit();

  const unboundTeams = useMemo(
    () => teams.filter((t) => isUnbound(t.projectId || "")),
    [teams]
  );
  const unboundTeamSessionIds = useMemo(
    () => collectTeamSessionIds(unboundTeams),
    [unboundTeams]
  );
  const unboundSessions = useMemo(
    () => sessions.filter((s) => isUnbound(s.projectId) && !unboundTeamSessionIds.has(s.id)),
    [sessions, unboundTeamSessionIds]
  );

  const visibleUnboundTeams = useMemo(
    () =>
      query
        ? unboundTeams.filter(
            (t) =>
              textMatchesQuery(t.title, query) ||
              t.members.some((m) => textMatchesQuery(m.name || m.role, query))
          )
        : unboundTeams,
    [unboundTeams, query]
  );
  const visibleUnbound = useMemo(
    () => (query ? unboundSessions.filter((s) => sessionMatchesQuery(s, query)) : unboundSessions),
    [unboundSessions, query]
  );

  useReportSidebarHit(
    "unbound",
    !query || visibleUnbound.length > 0 || visibleUnboundTeams.length > 0
  );

  const layoutIds = useMemo(() => new Set(layoutKey ? layoutKey.split("\0") : []), [layoutKey]);
  const unboundOpenIds = useMemo(
    () => new Set(unboundSessions.map((s) => s.id).filter((id) => layoutIds.has(id))),
    [unboundSessions, layoutIds]
  );

  const openSessionHistory = () => {
    uiStore.set({
      agentSessionsOpen: true,
      paletteOpen: false,
      quickOpen: false,
      snippetsOpen: false,
      terminalFindOpen: false,
    });
  };

  return (
    <SessionLocksProvider>
      <div
        className="relative flex h-full min-h-0 min-w-0 flex-col"
        data-sidebar-sessions=""
      >
        <ContextMenu>
          <ContextMenuTrigger asChild>
            <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-2 pb-6">
              {query && anyHit === false ? (
                <div className="px-2.5 py-1 text-[11px] text-muted-foreground/70">No matching sessions</div>
              ) : null}
              <BotsSection />
              {(visibleUnboundTeams.length > 0 || visibleUnbound.length > 0) && (
                <div className="mt-1 min-w-0 space-y-0.5">
                  {visibleUnboundTeams.map((team) => (
                    <TeamRow key={team.id} team={team} roles={roles} clis={clis} />
                  ))}
                  {visibleUnbound.map((s) => (
                    <SessionRow key={s.id} session={s} openInPane={unboundOpenIds.has(s.id)} />
                  ))}
                </div>
              )}
              <ProjectsSection />
            </div>
          </ContextMenuTrigger>
          <ContextMenuContent className="min-w-[13rem]">
            <ContextMenuItem onClick={() => void addProjectFolder()}>
              <FolderPlus className="size-3.5 opacity-70" />
              Add project…
            </ContextMenuItem>
            <ContextMenuItem
              onClick={() => window.dispatchEvent(new CustomEvent("qterm:new-project-group"))}
            >
              <Layers className="size-3.5 opacity-70" />
              New project group…
            </ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem onClick={() => openNewBot()}>
              <Bot className="size-3.5 opacity-70" />
              New bot…
            </ContextMenuItem>
            <ContextMenuItem onClick={() => openNewAutomation("")}>
              <Clock className="size-3.5 opacity-70" />
              New automation…
            </ContextMenuItem>
            <ContextMenuItem onClick={openSessionHistory}>
              <History className="size-3.5 opacity-70" />
              Session history
            </ContextMenuItem>
            <ContextMenuItem onClick={() => uiStore.set({ usageModalOpen: true })}>
              <BarChart3 className="size-3.5 opacity-70" />
              Usage
            </ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem
              onClick={() =>
                uiStore.set({
                  paletteOpen: true,
                  quickOpen: false,
                  agentSessionsOpen: false,
                  snippetsOpen: false,
                  terminalFindOpen: false,
                })
              }
            >
              <Command className="size-3.5 opacity-70" />
              Command palette…
            </ContextMenuItem>
            <ThemeContextSubmenu />
            <ContextMenuItem onClick={() => openSettings()}>
              <Settings className="size-3.5 opacity-70" />
              Settings…
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>
        <TeamDialogs />
        <SidebarSessionNav />
      </div>
    </SessionLocksProvider>
  );
}
