import { useUI } from "@/store/ui";
import { ToolPanelHost } from "./ToolPanelHost";
import { ToolPanelTabs } from "./ToolPanelTabs";
import { TOOL_PANEL_DEFAULT_PX, toolShellWidth } from "./sidebarLayout";
import { isToolsSidebarOpen } from "./toolsViewMemory";

/** Single right tools panel (files / git / browser / extensions), closed by default. */
export function ToolSidebar() {
  const view = useUI((s) => s.sidebarView);
  const panelOpen = isToolsSidebarOpen(view);
  if (!panelOpen) return null;

  const shellWidth = toolShellWidth(true);

  return (
    <aside
      className="motion-sidebar flex h-full shrink-0 flex-col overflow-hidden border-l border-sidebar-border/60 bg-sidebar text-sidebar-foreground titlebar-no-drag"
      style={{ width: shellWidth }}
      data-tool-panel={view}
      aria-label="Tools"
    >
      <ToolPanelTabs />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden" style={{ width: TOOL_PANEL_DEFAULT_PX }}>
        <ToolPanelHost />
      </div>
    </aside>
  );
}
