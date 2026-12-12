import { PanelLeft, PanelRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { BrowserTopChrome } from "@/features/browser";
import { BranchBadge } from "@/features/git";
import { toggleToolsSidebar } from "@/features/sidebar/toolsToggle";
import { isToolsSidebarOpen } from "@/features/sidebar/toolsViewMemory";
import { isUnbound } from "@/lib/sessions";
import { handleTitlebarDoubleClick } from "@/lib/window";
import { persistUIPrefs, uiStore, useUI } from "@/store/ui";
import { NavHistoryButtons } from "./NavHistoryButtons";

/** Window top bar: left/right toggles, back/forward, browser chrome, calm location (no brand). */
export function WorkspaceTopBar() {
  const sidebarOpen = useUI((s) => s.sidebarOpen);
  const sidebarView = useUI((s) => s.sidebarView);
  const browserPanel = useUI((s) => s.browserPanel);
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
  const toolsOpen = isToolsSidebarOpen(sidebarView);
  const browserOpen = !!browserPanel;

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

      <div
        className={
          browserOpen
            ? "min-w-0 max-w-[12rem] shrink truncate text-[12.5px] font-medium text-foreground/90"
            : "min-w-0 flex-1 truncate text-[12.5px] font-medium text-foreground/90"
        }
      >
        {title}
      </div>

      <BrowserTopChrome />

      {project && gitPath ? (
        <BranchBadge
          projectId={project.id}
          path={gitPath}
          paneId={focusedPaneId || `project:${project.id}`}
          className="titlebar-no-drag"
        />
      ) : null}

      <WithTooltip label={toolsOpen ? "Hide tools" : "Show tools"}>
        <Button
          size="icon"
          variant="ghost"
          className="size-7 shrink-0 text-muted-foreground titlebar-no-drag"
          aria-pressed={toolsOpen}
          aria-label={toolsOpen ? "Hide tools" : "Show tools"}
          onClick={() => toggleToolsSidebar()}
        >
          <PanelRight className="size-3.5" />
        </Button>
      </WithTooltip>
    </header>
  );
}
