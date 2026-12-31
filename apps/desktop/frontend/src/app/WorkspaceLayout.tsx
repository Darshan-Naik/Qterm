import { lazy, Suspense, useEffect } from "react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { AppSidebar, ToolSidebar } from "@/features/sidebar";
import { BrowserSurface } from "@/features/browser";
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
import { followSidebarRoom } from "@/lib/sidebars";
import { useUI } from "@/store/ui";

const UsageModal = lazy(() =>
  import("@/features/usage/UsageModal").then((m) => ({ default: m.UsageModal })),
);

export function WorkspaceLayout() {
  const usageModalOpen = useUI((s) => s.usageModalOpen);
  // Primitive selector: zen must not subscribe the whole chrome tree to unrelated store churn.
  const zenMode = useUI((s) => s.zenMode);
  useEffect(followSidebarRoom, []);

  return (
    <BarsProvider>
      <div
        className="relative flex h-full min-h-0 w-full min-w-0 flex-col bg-background text-foreground"
        data-zen={zenMode ? "on" : "off"}
      >
        <ExtensionStyles scope="app" />
        <TitleBarSlot zen={zenMode} />
        <div className="relative flex min-h-0 min-w-0 flex-1 overflow-hidden">
          {/* Keep the sidebar mounted (hidden) so project/session rows do not remount on zen exit. */}
          <div className={zenMode ? "hidden" : "contents"}>
            <AppSidebar />
            <ExtensionSidebar />
          </div>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            <div className="relative min-h-0 min-w-0 flex-1 overflow-hidden" data-region="workspace">
              <SplitGrid />
              <ExtensionPanelHost />
            </div>
            {zenMode ? null : <TerminalDrawer />}
          </div>
          <div className={zenMode ? "hidden" : "contents"}>
            <BrowserSurface />
          </div>
          <div className={zenMode ? "hidden" : "contents"}>
            <ErrorBoundary name="The tools panel">
              <ToolSidebar />
            </ErrorBoundary>
          </div>
          {zenMode ? null : <SidebarDrawer />}
        </div>
        {zenMode ? null : <WorkspaceBottomBar />}
        {usageModalOpen ? (
          <Suspense fallback={null}>
            <UsageModal />
          </Suspense>
        ) : null}
        <SchedulesHost />
        <RunScriptPaletteHost />
        <WorkspaceTabSync />
        <FocusFollowsTab />
      </div>
    </BarsProvider>
  );
}
