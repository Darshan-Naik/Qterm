import { useEffect, useMemo, useRef } from "react";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { ExtensionBoundary } from "./ExtensionBoundary";
import { ExtensionFrame } from "./ExtensionFrame";
import { ExtensionPanelPaneTabs } from "./ExtensionPanelPaneTabs";
import { ExtensionPanelTabs } from "./ExtensionPanelTabs";
import { panelKey } from "./panelTabs";
import { keepExtensionPanels, setOpenExtensionPanel, useExtensionPanelTabs } from "./runtimeStore";
import { useActiveExtensions } from "./store";

/**
 * Extension panels as workspace tabs, over the panes while one is in front.
 * Every open panel stays mounted so switching back is instant. Picking a
 * session or opening a file brings the panes back.
 */
export function ExtensionPanelHost() {
  const { tabs, active } = useExtensionPanelTabs();
  const extensions = useActiveExtensions();
  const focusedSessionId = useUI((s) => s.focusedSessionId);
  const hasPaneTabs = useUI((s) => s.splitTree !== null);

  const enabled = useMemo(() => new Set(extensions.map((e) => e.id)), [extensions]);
  useEffect(() => keepExtensionPanels(enabled), [enabled]);

  // Not on mount: a panel opened from a session keeps the front.
  const seen = useRef(focusedSessionId);
  useEffect(() => {
    if (seen.current === focusedSessionId) return;
    seen.current = focusedSessionId;
    setOpenExtensionPanel(null);
  }, [focusedSessionId]);

  if (tabs.length === 0) return null;
  return (
    <div className={cn("absolute inset-0 z-30 flex min-h-0 flex-col bg-panel", !active && "hidden")}>
      <div className="flex h-[35px] narrow:h-10 shrink-0 select-none items-stretch bg-rail shadow-[inset_0_-1px_0_var(--border)] titlebar-no-drag">
        <div className="flex min-w-0 flex-1 items-stretch overflow-x-auto [scrollbar-width:none]">
          {active ? <ExtensionPanelPaneTabs /> : null}
          <ExtensionPanelTabs hasPrecedingTabs={hasPaneTabs} />
        </div>
      </div>
      <div className="relative min-h-0 flex-1">
        {tabs.map((tab) => {
          const key = panelKey(tab);
          return (
            <div key={key} className={cn("absolute inset-0", key !== active && "hidden")}>
              <ExtensionBoundary extensionId={tab.extensionId}>
                <ExtensionFrame
                  extensionId={tab.extensionId}
                  entry={tab.entry}
                  kind="panel"
                  viewId={tab.panelId}
                  title={tab.title}
                  params={tab.params}
                />
              </ExtensionBoundary>
            </div>
          );
        })}
      </div>
    </div>
  );
}
