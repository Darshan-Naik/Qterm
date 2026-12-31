import type { TransitionEvent } from "react";
import { useLayoutSlide } from "@/hooks/useLayoutSlide";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { ArchivedListMenu } from "./ArchivedListMenu";
import { ArchivedSessionsSection } from "./ArchivedSessionsSection";
import { ProjectDragChip } from "./ProjectDragChip";
import { ProjectListMenu } from "./ProjectListMenu";
import { ProjectRail } from "./ProjectRail";
import { SelectionBar } from "./SelectionBar";
import { SessionListMenu } from "./SessionListMenu";
import { SessionLocksProvider } from "./SessionLocks";
import { SidebarFilterProvider } from "./SidebarFilter";
import { SidebarKeys } from "./SidebarKeys";
import { SidebarResizeHandle } from "./SidebarResizeHandle";
import { SidebarHeader } from "./SidebarHeader";
import { SessionsSidebarBody } from "./SessionsSidebarBody";
import { sidebarShellWidth } from "./sidebarLayout";

/** Left sidebar: New / search / menu header + bots/projects/sessions/worktrees/orchestrators hierarchy + docked archive. */
export function AppSidebar() {
  const open = useUI((s) => s.sidebars.left !== "hidden");
  const drawer = useUI((s) => s.sidebars.leftFloats);
  const width = useUI((s) => s.sidebarWidth);
  const layout = useUI((s) => s.sidebarLayout);
  const railWidth = useUI((s) => s.projectRailWidth);
  const rail = layout === "project" ? railWidth : 0;
  const shellWidth = sidebarShellWidth(width) + rail;
  const slide = useLayoutSlide();
  // What transitions inside it bubbles up here too.
  const onOwnWidth = (then: () => void) => (e: TransitionEvent) => {
    if (e.target === e.currentTarget && e.propertyName === "width") then();
  };

  return (
    <div
      data-region="left-sidebar"
      className={cn(
        "motion-sidebar flex h-full shrink-0 overflow-hidden border-r border-border/60",
        drawer && "absolute inset-y-0 left-0 z-40 max-w-[calc(100%-2.5rem)] shadow-dialog"
      )}
      style={{ width: open ? shellWidth : 0, borderRightWidth: open ? undefined : 0 }}
      aria-hidden={!open}
      inert={!open || undefined}
      // Over the workspace nothing is resized, so nothing waits for it.
      onTransitionRun={drawer ? undefined : onOwnWidth(slide.start)}
      onTransitionEnd={onOwnWidth(slide.end)}
      onTransitionCancel={onOwnWidth(slide.end)}
    >
      <div className="relative flex h-full min-w-0" style={{ width: shellWidth }}>
        <SidebarFilterProvider>
          <SessionLocksProvider>
          {rail ? <ProjectRail /> : null}
          <aside
            style={{ width }}
            className="flex h-full min-w-0 flex-col select-none bg-sidebar text-sidebar-foreground titlebar-no-drag"
            aria-label="Projects and sessions"
            data-sidebar-root=""
          >
            <div className="relative z-30 shrink-0 bg-sidebar px-2 pb-1.5 pt-2" data-vt-cover="sidebar-header">
              <SidebarHeader />
            </div>

            <div className="relative min-h-0 flex-1">
              <SessionsSidebarBody />
            </div>

            <ArchivedSessionsSection />
            <SelectionBar />
          </aside>
            <SessionListMenu />
            <ArchivedListMenu />
            <ProjectListMenu />
            <ProjectDragChip />
            <SidebarKeys />
          </SessionLocksProvider>
        </SidebarFilterProvider>
        <SidebarResizeHandle disabled={!open} offset={rail} />
      </div>
    </div>
  );
}
