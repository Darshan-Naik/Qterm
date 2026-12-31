import { CircleStop, Eye, UserRoundCheck } from "lucide-react";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu";
import { useSidebarNow } from "@/features/sidebar/SidebarFilter";
import { formatAge } from "@/features/sidebar/sidebarStatus";
import { cn } from "@/lib/utils";
import { orchestratorTabId } from "@/lib/workspaceTabs";
import { useUI } from "@/store/ui";
import { botActions } from "./botActions";
import { BotRunMark } from "./BotRunMark";
import { BotRunPlace } from "./BotRunPlace";
import type { BotRun } from "./runs";
import { useBotRunLook } from "./useBotRuns";

/** What a bot runs in a project, under it in the sidebar: opened to watch, and taken over from here. */
export function BotRunRow({ run, className }: { run: BotRun; className?: string }) {
  const tab = run.team ? orchestratorTabId(run.team.id) : run.sessionId;
  const active = useUI((s) => s.focusedSessionId === tab || s.focusedSessionId === run.sessionId);
  const at = useUI((s) => s.sessionActivityAt[run.sessionId]) || run.startedAt;
  const look = useBotRunLook(run);
  const now = useSidebarNow();
  const open = () => botActions.openRun(run);

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <button
          type="button"
          data-nav-row=""
          onClick={open}
          title={`${run.name} · ${look.label}`}
          className={cn(
            "flex min-h-7 w-full items-center gap-2 rounded-md py-1 pr-3 text-left text-xs transition-colors",
            "outline-none focus-ring-inset",
            active ? "bg-primary/10 font-medium text-foreground" : "text-foreground/75 hover:bg-hover hover:text-foreground",
            !look.live && !active && "opacity-65",
            className
          )}
        >
          <BotRunMark run={run} look={look} />
          <span className="min-w-0 flex-1 truncate leading-tight">{run.name}</span>
          <BotRunPlace run={run} />
          <span className={cn("shrink-0 text-micro tabular-nums", look.needsYou ? "text-status-waiting" : "text-muted-foreground")}>
            {look.needsYou ? "needs you" : formatAge(at, now)}
          </span>
        </button>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-48">
        <ContextMenuItem onClick={open}>
          <Eye className="size-3.5 opacity-70" />
          Open
        </ContextMenuItem>
        <ContextMenuItem onClick={() => void botActions.setRunAccess(run.sessionId, false)}>
          <UserRoundCheck className="size-3.5 opacity-70" />
          Take over
        </ContextMenuItem>
        {look.live ? (
          <ContextMenuItem onClick={() => void botActions.stopRun(run.sessionId)}>
            <CircleStop className="size-3.5 opacity-70" />
            Stop
          </ContextMenuItem>
        ) : null}
      </ContextMenuContent>
    </ContextMenu>
  );
}
