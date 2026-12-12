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
import { ContextBreadcrumb } from "./ContextBreadcrumb";
import { contextBreadcrumb } from "./contextBreadcrumb";
import { NavHistoryButtons } from "./NavHistoryButtons";

/** Window top bar: back/forward on the left, context in the center, browser and tools on the right. */
export function WorkspaceTopBar() {
  const sidebarOpen = useUI((s) => s.sidebarOpen);
  const sidebarView = useUI((s) => s.sidebarView);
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

  // Bound session uses its project. With no session, use the active project.
  // An unbound session is not placed under the active project. Never use a product name.
  const crumbProject = !session || !isUnbound(session.projectId) ? project : undefined;
  const segments = contextBreadcrumb({
    session: session ?? null,
    project: crumbProject ?? null,
  });
  const gitPath = session?.cwd || project?.path || "";
  const toolsOpen = isToolsSidebarOpen(sidebarView);

  return (
    <header
      className="grid h-[var(--titlebar-height)] shrink-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-b border-border/40 bg-background pr-3 titlebar-drag"
      style={{ paddingLeft: "var(--traffic-inset)" }}
      onDoubleClick={handleTitlebarDoubleClick}
    >
      <div className="flex items-center gap-2">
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
      </div>

      <div className="flex min-w-0 items-center justify-center overflow-hidden px-2">
        <ContextBreadcrumb segments={segments} />
      </div>

      <div className="flex items-center gap-2">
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
      </div>
    </header>
  );
}
