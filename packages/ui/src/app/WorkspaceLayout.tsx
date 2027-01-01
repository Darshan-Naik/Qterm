import { useLayoutEffect } from "react";
import { AnimatePresence } from "motion/react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AppSidebar, ToolSidebar } from "@/features/sidebar";
import { BarsProvider } from "@/features/bars";
import { SidebarDrawer, TitleBarSlot, WorkspaceBottomBar } from "@/features/chrome";
import { RunScriptPaletteHost } from "@/features/run-script/RunScriptPaletteHost";
import { FocusFollowsTab, SplitGrid, WorkspaceTabSync } from "@/features/panes";
import { TerminalDrawer } from "@/features/terminal";
import { SchedulesHost } from "@/features/schedules";
import {
  ExtensionPanelHost,
  ExtensionSidebar,
  ExtensionStyles,
} from "@/features/extensions";
import { SessionLocksProvider } from "@/features/sidebar/SessionLocks";
import { useNarrow } from "@/lib/narrow";
import { followSidebarRoom } from "@/lib/sidebars";
import { useUI } from "@/store/ui";
import { UsageModal } from "./lazyParts";

export function WorkspaceLayout() {
  const usageModalOpen = useUI((s) => s.usageModalOpen);
  // Primitive selector: zen must not subscribe the whole chrome tree to unrelated store churn.
  const zen = useUI((s) => s.zenMode);
  const narrow = useNarrow();
  // A phone has as little around the panes as it can already.
  const zenMode = zen && !narrow;
  // Before the first paint, so a sidebar that starts out hidden isn't seen sliding away.
  useLayoutEffect(followSidebarRoom, []);

  return (
    <SessionLocksProvider>
    <BarsProvider>
      <div
        className="relative flex h-full min-h-0 w-full min-w-0 flex-col bg-background text-foreground"
        data-zen={zenMode ? "on" : "off"}
      >
        <ExtensionStyles scope="app" />
        <TitleBarSlot look={narrow ? "narrow" : zenMode ? "zen" : "full"} />
        <div className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden narrow:overflow-visible">
          <AppSidebar />
          <ExtensionSidebar />
          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden narrow:relative">
            <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden" data-region="workspace">
              <SplitGrid />
              <ExtensionPanelHost />
            </div>
            <TerminalDrawer />
          </div>
          <ErrorBoundary name="The tools panel">
            <ToolSidebar />
          </ErrorBoundary>
          <SidebarDrawer />
        </div>
        {zenMode || narrow ? null : <WorkspaceBottomBar />}
        <AnimatePresence>{usageModalOpen ? <UsageModal /> : null}</AnimatePresence>
        <SchedulesHost />
        <RunScriptPaletteHost />
        <WorkspaceTabSync />
        <FocusFollowsTab />
      </div>
    </BarsProvider>
    </SessionLocksProvider>
  );
}
