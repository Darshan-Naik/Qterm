import { Plus } from "lucide-react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { WithTooltip } from "@/components/ui/tooltip";
import { SidebarUpdateOverlay } from "@/features/updates";
import { createDefaultAgentChat, createDefaultTerminal } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { SidebarFilterProvider } from "./SidebarFilter";
import { SidebarFooter } from "./SidebarFooter";
import { SidebarResizeHandle } from "./SidebarResizeHandle";
import { SidebarSearch } from "./SidebarSearch";
import { SessionsSidebarBody } from "./SessionsSidebarBody";
import { SIDEBAR_STICKY_SEAL, sidebarShellWidth } from "./sidebarLayout";

/** Left sidebar only: projects / sessions / worktrees / bots / teams hierarchy. */
export function AppSidebar() {
  const open = useUI((s) => s.sidebarOpen);
  const width = useUI((s) => s.sidebarWidth);
  const shellWidth = sidebarShellWidth(width);

  return (
    <div
      className="motion-sidebar flex h-full shrink-0 overflow-hidden"
      style={{ width: open ? shellWidth : 0 }}
      aria-hidden={!open}
    >
      <div className="flex h-full min-w-0" style={{ width: shellWidth }}>
        <SidebarFilterProvider>
          <aside
            style={{ width }}
            className="flex h-full min-w-0 flex-col select-none bg-sidebar text-sidebar-foreground titlebar-no-drag"
            aria-label="Projects and sessions"
          >
            <div className={cn("relative z-30 shrink-0 bg-sidebar px-3 pb-1 pt-2", SIDEBAR_STICKY_SEAL)}>
              <ContextMenu>
                <WithTooltip label="New session" side="right">
                  <ContextMenuTrigger asChild>
                    <button
                      type="button"
                      className="flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] leading-snug text-sidebar-foreground hover:bg-sidebar-accent/50"
                      onClick={() => void createDefaultAgentChat()}
                    >
                      <Plus className="size-4 shrink-0 opacity-60" />
                      <span>New</span>
                    </button>
                  </ContextMenuTrigger>
                </WithTooltip>
                <ContextMenuContent>
                  <ContextMenuItem onClick={() => void createDefaultAgentChat()}>
                    New session
                  </ContextMenuItem>
                  <ContextMenuItem onClick={() => void createDefaultTerminal()}>
                    New terminal
                  </ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>
              <SidebarSearch />
            </div>

            <div className="relative min-h-0 flex-1">
              <SessionsSidebarBody />
              <SidebarUpdateOverlay />
            </div>

            <SidebarFooter />
          </aside>
        </SidebarFilterProvider>
        <SidebarResizeHandle disabled={!open} />
      </div>
    </div>
  );
}
