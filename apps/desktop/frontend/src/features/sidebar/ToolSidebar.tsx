import { useUI } from "@/store/ui";
import { ToolActivityRail } from "./ToolActivityRail";
import { ToolPanelHost } from "./ToolPanelHost";
import { TOOL_PANEL_DEFAULT_PX, toolShellWidth } from "./sidebarLayout";

/** Right chrome: optional files/git/extension panel + thin activity strip. */
export function ToolSidebar() {
  const view = useUI((s) => s.sidebarView);
  const panelOpen = view !== "sessions";
  const shellWidth = toolShellWidth(panelOpen);

  return (
    <div
      className="motion-sidebar flex h-full shrink-0 overflow-hidden"
      style={{ width: shellWidth }}
      data-tool-panel={panelOpen ? view : "closed"}
    >
      <div className="flex h-full min-w-0" style={{ width: shellWidth }}>
        {panelOpen ? (
          <aside
            style={{ width: TOOL_PANEL_DEFAULT_PX }}
            className="flex h-full min-w-0 flex-col border-l border-sidebar-border/60 bg-sidebar text-sidebar-foreground titlebar-no-drag"
            aria-label="Tool panel"
          >
            <ToolPanelHost />
          </aside>
        ) : null}
        <ToolActivityRail />
      </div>
    </div>
  );
}
