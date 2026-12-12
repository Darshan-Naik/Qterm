import { BarChart3, Bot, Clock, Command, FolderPlus, History, Layers, Settings } from "lucide-react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { addProjectFolder } from "@/lib/menuActions";
import { openSettings, uiStore } from "@/store/ui";
import { BotsSection } from "@/features/bots";
import { openNewBot } from "@/features/bots/BotsSection";
import { openNewAutomation } from "@/features/automations";
import { TeamDialogs } from "@/features/teams";
import { SessionLocksProvider } from "./SessionLocks";
import { ProjectsSection } from "./ProjectsSection";
import { SidebarSessionNav } from "./SidebarSessionNav";
import { ThemeContextSubmenu } from "./ThemeContextSubmenu";
import { useSidebarAnyHit, useSidebarQuery } from "./SidebarFilter";

/** Calm left hierarchy: bots, then projects (with built-in Home pinned first). */
export function SessionsSidebarBody() {
  const query = useSidebarQuery();
  const anyHit = useSidebarAnyHit();

  const openSessionHistory = () => {
    uiStore.set({
      agentSessionsOpen: true,
      paletteOpen: false,
      quickOpen: false,
      snippetsOpen: false,
      terminalFindOpen: false,
    });
  };

  return (
    <SessionLocksProvider>
      <div
        className="relative flex h-full min-h-0 min-w-0 flex-col"
        data-sidebar-sessions=""
      >
        <ContextMenu>
          <ContextMenuTrigger asChild>
            <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-2 pb-6">
              {query && anyHit === false ? (
                <div className="px-2.5 py-1 text-[11px] text-muted-foreground/70">No matching sessions</div>
              ) : null}
              <BotsSection />
              <ProjectsSection />
            </div>
          </ContextMenuTrigger>
          <ContextMenuContent className="min-w-[13rem]">
            <ContextMenuItem onClick={() => void addProjectFolder()}>
              <FolderPlus className="size-3.5 opacity-70" />
              Add project…
            </ContextMenuItem>
            <ContextMenuItem
              onClick={() => window.dispatchEvent(new CustomEvent("qterm:new-project-group"))}
            >
              <Layers className="size-3.5 opacity-70" />
              New project group…
            </ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem onClick={() => openNewBot()}>
              <Bot className="size-3.5 opacity-70" />
              New bot…
            </ContextMenuItem>
            <ContextMenuItem onClick={() => openNewAutomation("")}>
              <Clock className="size-3.5 opacity-70" />
              New automation…
            </ContextMenuItem>
            <ContextMenuItem onClick={openSessionHistory}>
              <History className="size-3.5 opacity-70" />
              Session history
            </ContextMenuItem>
            <ContextMenuItem onClick={() => uiStore.set({ usageModalOpen: true })}>
              <BarChart3 className="size-3.5 opacity-70" />
              Usage
            </ContextMenuItem>
            <ContextMenuSeparator />
            <ContextMenuItem
              onClick={() =>
                uiStore.set({
                  paletteOpen: true,
                  quickOpen: false,
                  agentSessionsOpen: false,
                  snippetsOpen: false,
                  terminalFindOpen: false,
                })
              }
            >
              <Command className="size-3.5 opacity-70" />
              Command palette…
            </ContextMenuItem>
            <ThemeContextSubmenu />
            <ContextMenuItem onClick={() => openSettings()}>
              <Settings className="size-3.5 opacity-70" />
              Settings…
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>
        <TeamDialogs />
        <SidebarSessionNav />
      </div>
    </SessionLocksProvider>
  );
}
