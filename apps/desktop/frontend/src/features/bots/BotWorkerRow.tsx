import { Archive, CircleStop, Eye, UserRoundCheck } from "lucide-react";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { useSidebarNow } from "@/features/sidebar/SidebarFilter";
import { formatAge } from "@/features/sidebar/sidebarStatus";
import { projectAccent } from "@/lib/projectColors";
import { focusSession, isUnbound } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { botActions } from "./botActions";
import { botJobLook, botJobTime, isJobWaitingOnUser, isLiveJob, type BotJobData } from "./jobs";

/** One of a bot's workers, under it in the sidebar. */
export function BotWorkerRow({ botName, job, className }: { botName: string; job: BotJobData; className?: string }) {
  const isActive = useUI((s) => !!job.sessionId && s.focusedSessionId === job.sessionId);
  const project = useUI((s) =>
    isUnbound(job.projectId ?? "") ? undefined : s.projects.find((p) => p.id === job.projectId)
  );
  const now = useSidebarNow();
  const live = isLiveJob(job);
  const look = botJobLook(job);
  const at = botJobTime(job);
  const open = () => {
    if (job.sessionId) void focusSession(job.sessionId, { mode: "preview" });
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <button
          type="button"
          data-nav-row=""
          onClick={open}
          title={`${job.title || "Job"} · ${look.label}${project ? ` · ${project.name}` : ""}`}
          className={cn(
            "flex min-h-7 w-full items-center gap-2 rounded-md py-1 pr-3 text-left text-xs transition-colors",
            "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            isActive ? "bg-primary/10 font-medium text-foreground" : "text-foreground/75 hover:text-foreground",
            !live && !isActive && "opacity-65",
            className
          )}
        >
          <span
            aria-hidden
            className={cn(
              "size-1.5 shrink-0 rounded-full",
              !look.color && "bg-muted-foreground/50",
              job.status === "running" && "animate-pulse"
            )}
            style={look.color ? { backgroundColor: look.color } : undefined}
          />
          <span className="min-w-0 flex-1 truncate leading-tight">{job.title || "Job"}</span>
          {project ? (
            <span
              aria-hidden
              className="size-2 shrink-0 rounded-[3px]"
              style={{ backgroundColor: projectAccent(project.color) }}
            />
          ) : null}
          <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
            {isJobWaitingOnUser(job) ? "needs you" : at ? formatAge(at, now) : ""}
          </span>
        </button>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-48">
        <ContextMenuItem onClick={open}>
          <Eye className="size-3.5 opacity-70" />
          Open
        </ContextMenuItem>
        {job.sessionId ? (
          <ContextMenuItem onClick={() => void botActions.takeOverJob(job, botName)}>
            <UserRoundCheck className="size-3.5 opacity-70" />
            Take over…
          </ContextMenuItem>
        ) : null}
        <ContextMenuSeparator />
        {live ? (
          <ContextMenuItem onClick={() => void botActions.cancelJob(job)}>
            <CircleStop className="size-3.5 opacity-70" />
            Cancel job…
          </ContextMenuItem>
        ) : (
          <ContextMenuItem onClick={() => void botActions.archiveJob(job)}>
            <Archive className="size-3.5 opacity-70" />
            Archive
          </ContextMenuItem>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}
