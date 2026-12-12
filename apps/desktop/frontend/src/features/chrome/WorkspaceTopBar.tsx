import { PanelLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { BranchBadge } from "@/features/git";
import { isUnbound } from "@/lib/sessions";
import { handleTitlebarDoubleClick } from "@/lib/window";
import { persistUIPrefs, uiStore, useUI } from "@/store/ui";
import { NavHistoryButtons } from "./NavHistoryButtons";

/** Window top bar: traffic drag region, sidebar toggle, back/forward, calm location label. */
export function WorkspaceTopBar() {
  const sidebarOpen = useUI((s) => s.sidebarOpen);
  const sessions = useUI((s) => s.sessions);
  const projects = useUI((s) => s.projects);
  const focusedSessionId = useUI((s) => s.focusedSessionId);
  const focusedPaneId = useUI((s) => s.focusedPaneId);
  const activeScope = useUI((s) => s.activeScope);
  const session = sessions.find((s) => s.id === focusedSessionId);
  const project =
    session && !isUnbound(session.projectId)
      ? projects.find((p) => p.id === session.projectId)
      : projects.find((p) => p.id === activeScope && !isUnbound(p.id));

  // Session or project label only. Never fall back to the product brand here.
  const title = session?.name || project?.name || "";
  const gitPath = session?.cwd || project?.path || "";

  return (
    <header
      className="flex h-[var(--titlebar-height)] shrink-0 items-center gap-2 border-b border-border/40 bg-background pr-3 titlebar-drag"
      style={{ paddingLeft: "var(--traffic-inset)" }}
      onDoubleClick={handleTitlebarDoubleClick}
    >
      {!sidebarOpen ? (
        <WithTooltip label="Show sidebar">
          <Button
            size="icon"
            variant="ghost"
            className="size-7 shrink-0 text-muted-foreground titlebar-no-drag"
            onClick={() => {
              uiStore.set({ sidebarOpen: true });
              void persistUIPrefs();
            }}
          >
            <PanelLeft className="size-3.5" />
          </Button>
        </WithTooltip>
      ) : (
        <WithTooltip label="Hide sidebar">
          <Button
            size="icon"
            variant="ghost"
            className="size-7 shrink-0 text-muted-foreground titlebar-no-drag"
            onClick={() => {
              uiStore.set({ sidebarOpen: false });
              void persistUIPrefs();
            }}
          >
            <PanelLeft className="size-3.5" />
          </Button>
        </WithTooltip>
      )}

      <NavHistoryButtons />

      <div className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-foreground/90">
        {title}
      </div>

      {project && gitPath ? (
        <BranchBadge
          projectId={project.id}
          path={gitPath}
          paneId={focusedPaneId || `project:${project.id}`}
          className="titlebar-no-drag"
        />
      ) : null}
    </header>
  );
}
