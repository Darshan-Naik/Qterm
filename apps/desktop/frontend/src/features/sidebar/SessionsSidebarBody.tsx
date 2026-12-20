import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { BotsSection } from "@/features/bots";
import { OrchestratorDialogs } from "@/features/orchestrators";
import { useUI } from "@/store/ui";
import { AppMenuContextItems } from "./AppMenuContextItems";
import { SessionLocksProvider } from "./SessionLocks";
import { InboxView } from "./InboxView";
import { OneProjectColumn } from "./OneProjectColumn";
import { ProjectsSection } from "./ProjectsSection";
import { SidebarSessionNav } from "./SidebarSessionNav";
import { useCurrentRailProject } from "./useCurrentRailProject";
import { useSidebarAnyHit, useSidebarContentMatches, useSidebarQuery } from "./SidebarFilter";

/** Calm left hierarchy: bots, then projects (with built-in Home pinned first). */
export function SessionsSidebarBody() {
  const query = useSidebarQuery();
  const anyHit = useSidebarAnyHit();
  const searchingConversations = useSidebarContentMatches().pending;
  const groupBy = useUI((s) => s.sidebarGroupBy);
  const layout = useUI((s) => s.sidebarLayout);
  const currentProjectId = useCurrentRailProject();

  return (
    <SessionLocksProvider>
      <div
        className="relative flex h-full min-h-0 min-w-0 flex-col"
        data-sidebar-sessions=""
      >
        <ContextMenu>
          <ContextMenuTrigger asChild>
            <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-2 pb-6">
              {query && searchingConversations ? (
                <div className="px-2.5 py-1 text-[11px] text-muted-foreground/60">Searching conversations…</div>
              ) : query && anyHit === false ? (
                <div className="px-2.5 py-1 text-[11px] text-muted-foreground/70">No matching sessions</div>
              ) : null}
              {layout === "project" ? (
                <>
                  <OneProjectColumn projectId={currentProjectId} />
                  <BotsSection />
                </>
              ) : (
                <>
                  <BotsSection />
                  {groupBy === "project" ? <ProjectsSection /> : <InboxView groupBy={groupBy} />}
                </>
              )}
            </div>
          </ContextMenuTrigger>
          <ContextMenuContent className="min-w-[13rem]">
            <AppMenuContextItems />
          </ContextMenuContent>
        </ContextMenu>
        <OrchestratorDialogs />
        <SidebarSessionNav />
      </div>
    </SessionLocksProvider>
  );
}
