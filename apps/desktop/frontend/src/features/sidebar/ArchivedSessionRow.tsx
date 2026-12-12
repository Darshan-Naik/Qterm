import { RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { formatTime } from "@/lib/formatTime";
import { deleteArchivedSession, unarchiveSession } from "@/lib/sessionArchive";
import { useUI, type SessionInfo } from "@/store/ui";
import { useSidebarNow } from "./SidebarFilter";
import { formatAge } from "./sidebarStatus";

/** One archived session: its name and last-activity time, restore and delete on hover. */
export function ArchivedSessionRow({ session }: { session: SessionInfo }) {
  const now = useSidebarNow();
  const activity = useUI((s) => s.sessionActivityAt[session.id] || 0);
  const at = activity || (session.createdAt ? Date.parse(session.createdAt) : 0);
  const age = formatAge(at, now);
  return (
    <div className="group/arch relative flex h-7 items-center gap-1.5 rounded-md pl-5 pr-1 text-[12px] text-muted-foreground hover:bg-sidebar-accent/40 hover:text-sidebar-foreground">
      <span className="min-w-0 flex-1 truncate" title={session.name}>
        {session.name}
      </span>
      {age ? (
        <span
          className="shrink-0 text-[10.5px] tabular-nums text-muted-foreground/40 transition-opacity group-hover/arch:opacity-0 group-focus-within/arch:opacity-0"
          title={`Last active ${formatTime(at, now)}`}
        >
          {age}
        </span>
      ) : null}
      <div className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center opacity-0 transition-opacity group-hover/arch:opacity-100 group-focus-within/arch:opacity-100">
        <WithTooltip label="Restore">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-6 shrink-0"
            aria-label="Restore session"
            onClick={() => void unarchiveSession(session.id)}
          >
            <RotateCcw className="size-3" />
          </Button>
        </WithTooltip>
        <WithTooltip label="Delete forever">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-6 shrink-0 text-destructive"
            aria-label="Delete session forever"
            onClick={() => void deleteArchivedSession(session.id)}
          >
            <Trash2 className="size-3" />
          </Button>
        </WithTooltip>
      </div>
    </div>
  );
}
