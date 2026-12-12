import { useState } from "react";
import { X } from "lucide-react";
import { SetFocusedSession } from "../../../wailsjs/go/main/App";
import { WithTooltip } from "@/components/ui/tooltip";
import { isSessionWorktree } from "@/features/git";
import { TerminalShortcuts } from "@/lib/menuShortcuts";
import { closePane } from "@/lib/panes";
import { projectAccent } from "@/lib/projectColors";
import { isUnbound } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { uiStore, useUI } from "@/store/ui";
import { PaneContextMenu } from "./PaneContextMenu";
import { PaneTitle } from "./PaneTitle";

export { switchSessionView } from "./switchSessionView";

export function PaneChrome({
  paneId,
  sessionId,
}: {
  paneId: string;
  sessionId: string;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const sessions = useUI((s) => s.sessions);
  const projects = useUI((s) => s.projects);
  const focusedPaneId = useUI((s) => s.focusedPaneId);
  const split = useUI((s) => s.splitTree?.type === "split");
  const session = sessions.find((x) => x.id === sessionId);
  const project =
    session && !isUnbound(session.projectId)
      ? projects.find((p) => p.id === session.projectId)
      : undefined;
  const focused = focusedPaneId === paneId;
  const active = focused || !split;
  const worktree = !!project && !!session && isSessionWorktree(session.cwd, project.path);
  const accentColor = project?.color ? projectAccent(project.color) : null;

  const topAccent = accentColor
    ? active
      ? accentColor
      : `color-mix(in oklab, ${accentColor} 20%, transparent)`
    : split && focused
      ? "var(--primary)"
      : "transparent";

  const focusThisPane = () => {
    const cur = uiStore.get();
    if (cur.focusedPaneId !== paneId || cur.focusedSessionId !== sessionId) {
      uiStore.set({ focusedPaneId: paneId, focusedSessionId: sessionId });
      void SetFocusedSession(sessionId);
    }
  };

  return (
    <PaneContextMenu paneId={paneId} sessionId={sessionId} onOpenChange={setMenuOpen}>
      <div
        className="relative flex h-[35px] shrink-0 select-none items-stretch bg-rail shadow-[inset_0_-1px_0_var(--border)] titlebar-no-drag"
        onMouseDown={focusThisPane}
      >
        <div
          className={cn(
            "group/tab relative flex h-full min-w-0 max-w-[200px] items-center gap-3 overflow-hidden border-t-2 bg-panel px-3 text-xs tracking-[-0.005em] shadow-[inset_-1px_0_0_var(--border)] transition-colors [font-feature-settings:'tnum','cv11']",
            active || menuOpen ? "text-foreground" : "text-muted-foreground hover:text-foreground"
          )}
          style={{ borderTopColor: topAccent }}
          onMouseDown={(e) => {
            if (e.button === 1) {
              e.preventDefault();
              e.stopPropagation();
              void closePane(paneId);
            }
          }}
        >
          <PaneTitle key={sessionId} sessionId={sessionId} active={menuOpen} focused={active} />

          <WithTooltip label="Close tab" shortcut={TerminalShortcuts.close.label} side="bottom">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void closePane(paneId);
              }}
              onMouseDown={(e) => e.stopPropagation()}
              aria-label="Close tab"
              className="shrink-0 rounded p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <X className="size-3" />
            </button>
          </WithTooltip>
        </div>

        {worktree ? (
          <div className="ml-auto flex items-center pr-2.5">
            <span className="shrink-0 rounded bg-secondary/70 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
              Worktree
            </span>
          </div>
        ) : null}
      </div>
    </PaneContextMenu>
  );
}
