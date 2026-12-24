import { useState } from "react";
import { PanelLeft, PanelRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { BrowserTopChrome } from "@/features/browser";
import { ExtensionBarItems, useShownBarItems } from "@/features/extensions";
import { BranchBadge } from "@/features/git";
import { KeepAwakeButton } from "@/features/keep-awake";
import { RunScriptButton } from "@/features/run-script";
import { UpdateButton } from "@/features/updates";
import { LiveUsagePill } from "@/features/usage/LiveUsagePill";
import { PaneContextMenu } from "@/features/panes";
import { toggleToolsSidebar } from "@/features/sidebar/toolsToggle";
import { isToolsSidebarOpen } from "@/features/sidebar/toolsViewMemory";
import { projectAccent } from "@/lib/projectColors";
import { isUnbound } from "@/lib/sessions";
import { useBots } from "@/queries";
import { useShortcutLabel } from "@/hooks/useShortcutLabel";
import { handleTitlebarDoubleClick } from "@/lib/window";
import { cn } from "@/lib/utils";
import { persistUIPrefs, uiStore, useUI } from "@/store/ui";
import { ContextBreadcrumb } from "./ContextBreadcrumb";
import { contextBreadcrumb } from "./breadcrumb";
import { NavHistoryButtons } from "./NavHistoryButtons";
import { SnippetsButton } from "./SnippetsButton";
import { TerminalToggleButton } from "./TerminalToggleButton";

/** Window top bar: back/forward on the left, clickable context in the center, git/browser/tools on the right. */
export function WorkspaceTopBar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const sidebarOpen = useUI((s) => s.sidebarOpen);
  const sidebarView = useUI((s) => s.sidebarView);
  const sessions = useUI((s) => s.sessions);
  const projects = useUI((s) => s.projects);
  const focusedSessionId = useUI((s) => s.focusedSessionId);
  const focusedPaneId = useUI((s) => s.focusedPaneId);
  const activeScope = useUI((s) => s.activeScope);
  const extensionItems = useShownBarItems("titleBar");
  const { data: botsData } = useBots();
  const session = sessions.find((s) => s.id === focusedSessionId);
  const project =
    session && !isUnbound(session.projectId)
      ? projects.find((p) => p.id === session.projectId)
      : projects.find((p) => p.id === activeScope && !isUnbound(p.id));

  // Bound session uses its project. With no session, use the active project.
  // An unbound session belongs under Home unless it is a bot's own conversation.
  const crumbProject = !session || !isUnbound(session.projectId) ? project : undefined;
  const isBotSession =
    !!session &&
    (!!session.botId ||
      ((botsData as Array<{ sessionId?: string }> | undefined) || []).some(
        (b) => b.sessionId === session.id
      ));
  const isHomeContext =
    !crumbProject && (session ? isUnbound(session.projectId) && !isBotSession : isUnbound(activeScope));
  const group = useUI((s) =>
    crumbProject?.groupId ? s.projectGroups.find((g) => g.id === crumbProject.groupId) : undefined
  );
  const segments = contextBreadcrumb({
    session: session ?? null,
    project: crumbProject ?? (isHomeContext ? { name: "Home", path: "" } : null),
    group: group ?? null,
  });
  const gitPath = session?.cwd || crumbProject?.path || "";
  const accentColor = crumbProject?.color ? projectAccent(crumbProject.color) : null;
  const toolsOpen = isToolsSidebarOpen(sidebarView);
  const sidebarShortcut = useShortcutLabel("toggleSidebar");
  const toolsShortcut = useShortcutLabel("toggleToolsSidebar");
  const quickOpenShortcut = useShortcutLabel("quickOpen");

  const breadcrumbButton = (
    <WithTooltip label="Quick open" shortcut={quickOpenShortcut} disabled={menuOpen}>
      <button
        type="button"
        className={cn(
          "flex min-w-0 max-w-full cursor-pointer items-center rounded-md px-2 py-1 text-[12.5px] text-foreground/80 transition-colors hover:bg-accent/40 hover:text-foreground titlebar-no-drag",
          menuOpen && "bg-accent/60 text-foreground"
        )}
        onClick={() => uiStore.set({ quickOpen: true, paletteOpen: false })}
      >
        <ContextBreadcrumb segments={segments} />
      </button>
    </WithTooltip>
  );

  return (
    <header
      className="relative grid h-[var(--titlebar-height)] shrink-0 grid-cols-[minmax(max-content,1fr)_minmax(0,auto)_minmax(max-content,1fr)] items-center gap-3 border-b border-border/60 bg-titlebar pr-2 transition-[padding] duration-200 ease-out titlebar-drag"
      style={{ paddingLeft: "var(--traffic-inset)" }}
      onDoubleClick={handleTitlebarDoubleClick}
    >
      {accentColor ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-[2px] opacity-85"
          style={{
            background: `linear-gradient(to right, transparent, ${accentColor} 12%, ${accentColor} 88%, transparent)`,
          }}
        />
      ) : null}

      <div className="flex min-w-0 items-center">
        <WithTooltip label={sidebarOpen ? "Hide sidebar" : "Show sidebar"} shortcut={sidebarShortcut}>
          <Button
            size="icon"
            variant="ghost"
            className={cn(
              "size-7 shrink-0 rounded-md text-muted-foreground titlebar-no-drag",
              sidebarOpen && "text-foreground/80"
            )}
            aria-pressed={sidebarOpen}
            aria-label={sidebarOpen ? "Hide sidebar" : "Show sidebar"}
            onClick={() => {
              uiStore.set({ sidebarOpen: !sidebarOpen });
              void persistUIPrefs();
            }}
          >
            <PanelLeft className="size-4" />
          </Button>
        </WithTooltip>

        <NavHistoryButtons />
      </div>

      <div className="flex min-w-0 max-w-[46vw] items-center justify-center overflow-hidden px-1">
        {segments.length > 0 && focusedPaneId && session ? (
          <PaneContextMenu paneId={focusedPaneId} sessionId={session.id} onOpenChange={setMenuOpen}>
            <span className="inline-flex min-w-0 max-w-full">{breadcrumbButton}</span>
          </PaneContextMenu>
        ) : (
          breadcrumbButton
        )}
      </div>

      <div className="flex min-w-0 items-center justify-end gap-1" data-region="titlebar-actions">
        <ExtensionBarItems items={extensionItems} />

        <UpdateButton />

        <LiveUsagePill />

        {crumbProject && gitPath ? (
          <BranchBadge
            projectId={crumbProject.id}
            path={gitPath}
            paneId={focusedPaneId || `project:${crumbProject.id}`}
            className="titlebar-no-drag"
          />
        ) : null}

        <KeepAwakeButton />

        <TerminalToggleButton />

        <BrowserTopChrome />

        <RunScriptButton />

        <SnippetsButton />

        <WithTooltip label={toolsOpen ? "Hide tools" : "Show tools"} shortcut={toolsShortcut}>
          <Button
            size="icon"
            variant="ghost"
            className={cn(
              "size-7 shrink-0 rounded-md text-muted-foreground titlebar-no-drag",
              toolsOpen && "text-foreground/80"
            )}
            aria-pressed={toolsOpen}
            aria-label={toolsOpen ? "Hide tools" : "Show tools"}
            onClick={() => toggleToolsSidebar()}
          >
            <PanelRight className="size-4" />
          </Button>
        </WithTooltip>
      </div>
    </header>
  );
}
