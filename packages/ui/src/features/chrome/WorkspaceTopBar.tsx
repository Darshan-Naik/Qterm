import { useRef } from "react";
import { BarAreaView, BarOverflowMenu, useBars, useTitleBarFolds } from "@/features/bars";
import { PaneContextMenu } from "@/features/panes";
import { UpdateButton } from "@/features/updates";
import { projectAccent } from "@/lib/projectColors";
import { handleTitlebarDoubleClick } from "@/lib/window";
import { useUI } from "@/store/ui";
import { ContextBreadcrumb } from "./ContextBreadcrumb";
import { NavHistoryButtons } from "./NavHistoryButtons";
import { SidebarButton } from "./SidebarButton";
import { ToolsButton } from "./ToolsButton";
import { useWorkspacePlace } from "./useWorkspacePlace";

/**
 * Window top bar: navigation on the left, where the window is in the center, the
 * tools toggle on the right, and the items the user keeps at either end. In a
 * narrow window the items fold into a menu before the center is squeezed.
 */
export function WorkspaceTopBar() {
  const headerRef = useRef<HTMLElement>(null);
  const focusedPaneId = useUI((s) => s.focusedPaneId);
  const place = useWorkspacePlace();
  const { session, project, bot } = place;
  const { onContextMenu } = useBars();
  const { ids: folded, hideNav } = useTitleBarFolds(headerRef);
  const accent = bot?.color ?? (project?.color ? projectAccent(project.color) : null);

  return (
    <header
      ref={headerRef}
      data-region="titlebar"
      onContextMenu={onContextMenu}
      className="relative grid h-full grid-cols-[minmax(auto,1fr)_minmax(0,auto)_minmax(auto,1fr)] items-center gap-3 overflow-hidden select-none border-b border-border/60 bg-titlebar pr-2 transition-[padding] duration-200 ease-out titlebar-drag"
      style={{ paddingLeft: "var(--traffic-inset)" }}
      onDoubleClick={handleTitlebarDoubleClick}
    >
      {accent ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] opacity-85"
          style={{ background: `linear-gradient(to right, transparent, ${accent} 12%, ${accent} 88%, transparent)` }}
        />
      ) : null}

      <div className="flex items-center gap-1 justify-self-start">
        <SidebarButton />
        {hideNav ? null : <NavHistoryButtons />}
        <BarAreaView area="top-left" folded={folded} />
      </div>

      {session && focusedPaneId ? (
        <PaneContextMenu paneId={focusedPaneId} sessionId={session.id}>
          <div className="flex min-w-0 max-w-full justify-self-center">
            <ContextBreadcrumb place={place} />
          </div>
        </PaneContextMenu>
      ) : (
        <ContextBreadcrumb place={place} className="justify-self-center" />
      )}

      <div className="flex items-center gap-1 justify-self-end">
        <div data-bar-fixed="right" className="flex shrink-0 items-center empty:hidden">
          <UpdateButton />
        </div>
        <BarAreaView area="top-right" folded={folded} />
        {folded.length > 0 || hideNav ? (
          <BarOverflowMenu ids={folded}>{hideNav ? <NavHistoryButtons /> : null}</BarOverflowMenu>
        ) : null}
        <ToolsButton />
      </div>
    </header>
  );
}
