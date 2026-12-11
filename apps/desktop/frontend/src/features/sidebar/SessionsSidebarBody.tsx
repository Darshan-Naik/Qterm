import { useMemo } from "react";
import { isUnbound } from "@/lib/sessions";
import { collectSessionIds, useUI } from "@/store/ui";
import { AutomationsSection } from "@/features/automations";
import { BotsSection } from "@/features/bots";
import { TeamsSection } from "@/features/teams";
import { SessionRow } from "./SessionRow";
import { ProjectsSection } from "./ProjectsSection";
import { ArchivedSessionsSection } from "./ArchivedSessionsSection";
import { SidebarSessionNav } from "./SidebarSessionNav";

/** Calm left hierarchy: projects, sessions, worktrees, teams, bots. */
export function SessionsSidebarBody() {
  const sessions = useUI((s) => s.sessions);
  const splitTree = useUI((s) => s.splitTree);

  const unboundSessions = useMemo(
    () => sessions.filter((s) => isUnbound(s.projectId)),
    [sessions]
  );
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
        {unboundSessions.length > 0 && (
          <div className="mt-1 space-y-0.5">
            {unboundSessions.map((s) => (
              <SessionRow key={s.id} session={s} openInPane={unboundOpenIds.has(s.id)} />
            ))}
          </div>
        )}
        <ProjectsSection />
        <TeamsSection />
        <BotsSection />
        <AutomationsSection />
        <ArchivedSessionsSection />
      </div>
      <SidebarSessionNav />
    </div>
  );
}
