import { RotateCcw, Trash2 } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { formatTime } from "@/lib/formatTime";
import { deleteArchivedSession, unarchiveSession } from "@/lib/sessionArchive";
import {
  refreshHistoryAgents,
  requestDeleteWithHistory,
  useHasAgentHistory,
} from "@/lib/sessionHistoryDelete";
import { useUI, type SessionInfo } from "@/store/ui";
import { AgentIcon } from "./AgentIcon";
import { useSidebarNow } from "./SidebarFilter";
import { formatAge } from "./sidebarStatus";

/** One archived session: its name and last-activity time, restore and delete on hover. */
export function ArchivedSessionRow({ session }: { session: SessionInfo }) {
  const now = useSidebarNow();
  const activity = useUI((s) => s.sessionActivityAt[session.id] || 0);
  const hasHistory = useHasAgentHistory(session);
  const at = activity || (session.createdAt ? Date.parse(session.createdAt) : 0);
  const age = formatAge(at, now);
  const agent = session.adapterId || session.agentCli || undefined;
  return (
    <ContextMenu
      onOpenChange={(open) => {
        if (open) void refreshHistoryAgents();
      }}
    >
      <ContextMenuTrigger asChild>
        <div className="group/arch relative flex items-center gap-2 rounded-md px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground">
          <AgentIcon agent={agent} className="size-3 shrink-0 opacity-70" />
          <span className="min-w-0 flex-1 truncate" title={session.name}>
            {session.name}
          </span>
          {age ? (
            <span
              className="shrink-0 text-[10px] tabular-nums text-muted-foreground/40 transition-opacity group-hover/arch:opacity-0 group-focus-within/arch:opacity-0"
              title={`Last active ${formatTime(at, now)}`}
            >
              {age}
            </span>
          ) : null}
          <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-0.5 opacity-0 transition-opacity group-hover/arch:opacity-100 group-focus-within/arch:opacity-100">
            <WithTooltip label="Restore">
              <button
                type="button"
                className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-foreground"
                aria-label="Restore session"
                onClick={() => void unarchiveSession(session.id)}
              >
                <RotateCcw className="size-3" />
              </button>
            </WithTooltip>
            <WithTooltip label="Delete forever">
              <button
                type="button"
                className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:text-destructive"
                aria-label="Delete session forever"
                onClick={() => void deleteArchivedSession(session.id)}
              >
                <Trash2 className="size-3" />
              </button>
            </WithTooltip>
          </div>
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent className="min-w-[13rem]">
        <ContextMenuItem onClick={() => void unarchiveSession(session.id)}>
          <RotateCcw className="size-3.5 opacity-70" />
          Restore
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem
          className="text-destructive focus:bg-destructive/10 focus:text-destructive"
          onClick={() => void deleteArchivedSession(session.id)}
        >
          <Trash2 className="size-3.5 opacity-70" />
          Delete forever
        </ContextMenuItem>
        {hasHistory ? (
          <ContextMenuItem
            className="text-destructive focus:bg-destructive/10 focus:text-destructive"
            onClick={() => void requestDeleteWithHistory(session)}
          >
            <Trash2 className="size-3.5 opacity-70" />
            Delete session & history
          </ContextMenuItem>
        ) : null}
      </ContextMenuContent>
    </ContextMenu>
  );
}
