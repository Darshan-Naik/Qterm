import { useRef } from "react";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { BotsSection } from "@/features/bots";
import { OrchestratorDialogs } from "@/features/orchestrators";
import { ViewTransitionScope } from "@/lib/viewTransition";
import { useUI } from "@/store/ui";
import { AppMenuContextItems } from "./AppMenuContextItems";
import { InboxView } from "./InboxView";
import { OneProjectColumn } from "./OneProjectColumn";
import { ProjectsSection } from "./ProjectsSection";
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
  // Its scrollbar always keeps its place (overflow-y-scroll): a fold that makes
  // the list fit would otherwise widen every row as it glides.
  const scopeRef = useRef<HTMLDivElement>(null);

  return (
      <div
        className="relative flex h-full min-h-0 min-w-0 flex-col"
        data-sidebar-sessions=""
      >
        <ContextMenu>
          <ContextMenuTrigger asChild>
            <div
              ref={scopeRef}
              data-vt-scope=""
              className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-scroll overscroll-contain pb-6 pl-2"
            >
              <ViewTransitionScope.Provider value={scopeRef}>
              {query && searchingConversations ? (
                <div className="px-2.5 py-1 text-meta text-muted-foreground/70">Searching conversations…</div>
              ) : query && anyHit === false ? (
                <div className="px-2.5 py-1 text-meta text-muted-foreground/70">No matching sessions</div>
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
              </ViewTransitionScope.Provider>
            </div>
          </ContextMenuTrigger>
          <ContextMenuContent className="min-w-[13rem]">
            <AppMenuContextItems />
          </ContextMenuContent>
        </ContextMenu>
        <OrchestratorDialogs />
      </div>
  );
}
