import { useMemo } from "react";
import { isUnbound } from "@/lib/sessions";
import { collectSessionIds, useUI } from "@/store/ui";
import { BotsSection } from "@/features/bots";
import { TeamsSection } from "@/features/teams";
import { SessionRow } from "./SessionRow";
import { ProjectsSection } from "./ProjectsSection";
import { ArchivedSessionsSection } from "./ArchivedSessionsSection";
import { SidebarSessionNav } from "./SidebarSessionNav";
import { useReportSidebarHit, useSidebarAnyHit, useSidebarQuery } from "./SidebarFilter";
import { sessionMatchesQuery } from "./sidebarQuery";

/** Calm left hierarchy: projects, sessions, worktrees, teams, bots. Automations live elsewhere. */
export function SessionsSidebarBody() {
  const sessions = useUI((s) => s.sessions);
  const splitTree = useUI((s) => s.splitTree);

  const query = useSidebarQuery();
  const anyHit = useSidebarAnyHit();
  const unboundSessions = useMemo(
    () => sessions.filter((s) => isUnbound(s.projectId)),
    [sessions]
  );
  const visibleUnbound = useMemo(
    () => (query ? unboundSessions.filter((s) => sessionMatchesQuery(s, query)) : unboundSessions),
    [unboundSessions, query]
  );
  useReportSidebarHit("unbound", !query || visibleUnbound.length > 0);
  const layoutIds = useMemo(() => new Set(collectSessionIds(splitTree)), [splitTree]);
  const unboundOpenIds = useMemo(
    () => new Set(unboundSessions.map((s) => s.id).filter((id) => layoutIds.has(id))),
    [unboundSessions, layoutIds]
  );

  return (
    <div
      className="relative flex h-full min-h-0 flex-col"
      data-sidebar-sessions=""
    >
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-12">
        {query && anyHit === false ? (
          <div className="px-2.5 py-2 text-[12px] text-muted-foreground/70">No matches</div>
        ) : null}
        {visibleUnbound.length > 0 && (
          <div className="mt-1 space-y-0.5">
            {visibleUnbound.map((s) => (
              <SessionRow key={s.id} session={s} openInPane={unboundOpenIds.has(s.id)} />
            ))}
          </div>
        )}
        <ProjectsSection />
        <TeamsSection />
        <BotsSection />
        <ArchivedSessionsSection />
      </div>
      <SidebarSessionNav />
    </div>
  );
}
