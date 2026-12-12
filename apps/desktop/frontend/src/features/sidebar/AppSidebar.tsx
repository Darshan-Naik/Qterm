import { SidebarUpdateOverlay } from "@/features/updates";
import { useUI } from "@/store/ui";
import { ArchivedSessionsSection } from "./ArchivedSessionsSection";
import { SidebarFilterProvider } from "./SidebarFilter";
import { SidebarResizeHandle } from "./SidebarResizeHandle";
import { SidebarSearch } from "./SidebarSearch";
import { SessionsSidebarBody } from "./SessionsSidebarBody";
import { sidebarShellWidth } from "./sidebarLayout";

/** Left sidebar: quiet search + bots/projects/sessions/worktrees/teams hierarchy + docked archive. */
export function AppSidebar() {
  const open = useUI((s) => s.sidebarOpen);
  const width = useUI((s) => s.sidebarWidth);
  const shellWidth = sidebarShellWidth(width);

  return (
    <div
      className="motion-sidebar flex h-full shrink-0 overflow-hidden border-r border-border/60"
      style={{ width: open ? shellWidth : 0, borderRightWidth: open ? undefined : 0 }}
      aria-hidden={!open}
      inert={!open || undefined}
    >
      <div className="relative flex h-full min-w-0" style={{ width: shellWidth }}>
        <SidebarFilterProvider>
          <aside
            style={{ width }}
            className="flex h-full min-w-0 flex-col select-none bg-sidebar text-sidebar-foreground titlebar-no-drag"
            aria-label="Projects and sessions"
          >
            <div className="relative z-30 shrink-0 bg-sidebar px-2 pb-1.5 pt-2">
              <SidebarSearch />
            </div>

            <div className="relative min-h-0 flex-1">
              <SessionsSidebarBody />
              <SidebarUpdateOverlay />
            </div>

            <ArchivedSessionsSection />
          </aside>
        </SidebarFilterProvider>
        <SidebarResizeHandle disabled={!open} />
      </div>
    </div>
  );
}
