import { useEffect, useMemo, useRef } from "react";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { ExtensionBoundary } from "./ExtensionBoundary";
import { ExtensionFrame } from "./ExtensionFrame";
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
  const overlay = useUI((s) => s.editorOverlay);
  const sessionName = useUI((s) => s.sessions.find((x) => x.id === s.focusedSessionId)?.name);

  const enabled = useMemo(() => new Set(extensions.map((e) => e.id)), [extensions]);
  useEffect(() => keepExtensionPanels(enabled), [enabled]);

  // Not on mount: a panel opened from a session keeps the front.
  const seen = useRef({ focusedSessionId, overlay });
  useEffect(() => {
    const prev = seen.current;
    seen.current = { focusedSessionId, overlay };
    if (prev.focusedSessionId !== focusedSessionId || (overlay && prev.overlay !== overlay)) {
      setOpenExtensionPanel(null);
    }
  }, [focusedSessionId, overlay]);

  if (tabs.length === 0) return null;
  return (
    <div className={cn("absolute inset-0 z-30 flex min-h-0 flex-col bg-panel", !active && "hidden")}>
      <div className="flex h-[35px] shrink-0 select-none items-stretch bg-rail shadow-[inset_0_-1px_0_var(--border)] titlebar-no-drag">
        <div className="flex min-w-0 flex-1 items-stretch overflow-x-auto [scrollbar-width:none]">
          {sessionName ? (
            <button
              type="button"
              className="flex h-full max-w-[216px] shrink-0 items-center px-3.5 text-xs text-muted-foreground opacity-[0.62] shadow-[inset_-1px_0_0_var(--border)] transition-opacity hover:bg-accent/35 hover:text-foreground hover:opacity-95"
              onClick={() => setOpenExtensionPanel(null)}
            >
              <span className="truncate">{sessionName}</span>
            </button>
          ) : null}
          <ExtensionPanelTabs hasPrecedingTabs={!!sessionName} />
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
