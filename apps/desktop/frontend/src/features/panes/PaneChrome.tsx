import { useState } from "react";
import { useUI } from "@/store/ui";
import { isUnbound } from "@/lib/sessions";
import { isSessionWorktree } from "@/features/git";
import { projectAccent } from "@/lib/projectColors";
import { cn } from "@/lib/utils";
import { PaneContextMenu } from "./PaneContextMenu";
import { PaneTitle } from "./PaneTitle";
import { PaneViewSwitch } from "./PaneViewSwitch";
import { switchSessionView } from "./switchSessionView";
import { useSessionViewLocked } from "./viewLock";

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
  const worktree = !!project && !!session && isSessionWorktree(session.cwd, project.path);
  const isChat = session?.view === "chat";
  const viewLocked = useSessionViewLocked(sessionId);
  const canHandOff =
    !viewLocked && !!(session?.kind === "agent" || session?.adapterId || session?.agentCli);
  const accentColor = project?.color ? projectAccent(project.color) : null;

  return (
    <PaneContextMenu paneId={paneId} sessionId={sessionId} onOpenChange={setMenuOpen}>
      <div
        className={cn(
          "group/chrome relative flex h-8 shrink-0 select-none items-center gap-1.5 border-b pl-2.5 pr-2 transition-colors titlebar-no-drag",
          focused ? "border-border/50 bg-panel" : "border-border/60 bg-rail"
        )}
      >
        {split && accentColor ? (
          <span
            className="pointer-events-none absolute inset-x-0 top-0 h-[2px] transition-opacity"
            style={{
              backgroundColor: accentColor,
              opacity: focused ? 0.9 : 0.25,
            }}
            aria-hidden
          />
        ) : split && focused ? (
          <span
            className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-primary/70"
            aria-hidden
          />
        ) : null}

        <PaneTitle key={sessionId} sessionId={sessionId} active={menuOpen} focused={focused} />

        {worktree ? (
          <span className="shrink-0 rounded bg-secondary/70 px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
            Worktree
          </span>
        ) : null}

        {canHandOff ? (
          <div className="ml-auto flex min-w-0 items-center">
            <PaneViewSwitch
              view={isChat ? "chat" : "cli"}
              onSelect={(next) => void switchSessionView(sessionId, next)}
              dimmed={split && !focused}
            />
          </div>
        ) : null}
      </div>
    </PaneContextMenu>
  );
}
