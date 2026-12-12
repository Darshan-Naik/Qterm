import { Plus, Terminal } from "lucide-react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { SidebarUpdateOverlay } from "@/features/updates";
import { createDefaultAgentChat, createDefaultTerminal } from "@/lib/sessions";
import { useUI } from "@/store/ui";
import { ArchivedSessionsSection } from "./ArchivedSessionsSection";
import { SidebarFilterProvider } from "./SidebarFilter";
import { SidebarResizeHandle } from "./SidebarResizeHandle";
import { SidebarSearch } from "./SidebarSearch";
import { SessionsSidebarBody } from "./SessionsSidebarBody";
import { sidebarShellWidth } from "./sidebarLayout";

/** Left sidebar: quiet search + projects/sessions/worktrees/bots/teams hierarchy + docked archive. */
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
      <div className="flex h-full min-w-0" style={{ width: shellWidth }}>
        <SidebarFilterProvider>
          <aside
            style={{ width }}
            className="flex h-full min-w-0 flex-col select-none bg-sidebar text-sidebar-foreground titlebar-no-drag"
            aria-label="Projects and sessions"
          >
            <div className="relative z-30 flex shrink-0 items-center gap-0.5 bg-sidebar px-2 pb-1.5 pt-2">
              <div className="min-w-0 flex-1">
                <SidebarSearch />
              </div>
              <ContextMenu>
                <WithTooltip label="New session" side="bottom">
                  <ContextMenuTrigger asChild>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-7 shrink-0 text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"
                      aria-label="New session"
                      onClick={() => void createDefaultAgentChat()}
                    >
                      <Plus className="size-3.5" />
                    </Button>
                  </ContextMenuTrigger>
                </WithTooltip>
                <ContextMenuContent>
                  <ContextMenuItem onClick={() => void createDefaultAgentChat()}>
                    <Plus className="size-3.5 opacity-70" />
                    New session
                  </ContextMenuItem>
                  <ContextMenuItem onClick={() => void createDefaultTerminal()}>
                    <Terminal className="size-3.5 opacity-70" />
                    New terminal
                  </ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>
              <WithTooltip label="New terminal" side="bottom">
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-7 shrink-0 text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-foreground"
                  aria-label="New terminal"
                  onClick={() => void createDefaultTerminal()}
                >
                  <Terminal className="size-3.5" />
                </Button>
              </WithTooltip>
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
