import { Archive } from "lucide-react";
import { InlineMarkdown } from "@/components/markdown/InlineMarkdown";
import { ProjectDot } from "@/components/project";
import { Button } from "@/components/ui/button";
import { stripInlineMarkdown } from "@/lib/inlineMarkdown";
import { isUnbound } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { botActions } from "./botActions";
import { botJobLook, isLiveJob, jobDetail, type BotJobData } from "./jobs";

type Props = {
  job: BotJobData;
  /** Its worker is the one on show beside the chat. */
  shown: boolean;
  onOpen: (sessionId: string) => void;
};

/** A job in the strip over a bot's message box: the row itself opens and closes its worker. */
export function BotJobStripRow({ job, shown, onOpen }: Props) {
  const project = useUI((s) =>
    job.projectId && !isUnbound(job.projectId) ? s.projects.find((p) => p.id === job.projectId) : undefined
  );
  const { sessionId } = job;
  const look = botJobLook(job);
  const detail = jobDetail(job);
  const loud = job.status === "needs-you" || job.status === "failed";

  return (
    <li
      className={cn(
        "flex items-center gap-1 pr-2 text-xs transition-colors",
        shown ? "bg-accent" : sessionId && "hover:bg-hover"
      )}
    >
      <button
        type="button"
        disabled={!sessionId}
        aria-pressed={shown}
        onClick={() => sessionId && onOpen(sessionId)}
        className="flex min-w-0 flex-1 items-center gap-2 py-1.5 pl-2.5 text-left focus-ring-inset"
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
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5">
            <span className="truncate font-medium text-foreground/90">{job.title || "Job"}</span>
            {project ? (
              <span className="inline-flex shrink-0 items-center gap-1 text-meta text-muted-foreground">
                <ProjectDot color={project.color} />
                {project.name}
              </span>
            ) : null}
            <span className="shrink-0 text-meta text-muted-foreground" style={loud ? { color: look.color } : undefined}>
              {look.label}
            </span>
          </span>
          {detail ? (
            <span className="block truncate text-meta text-muted-foreground" title={stripInlineMarkdown(detail)}>
              <InlineMarkdown text={detail} />
            </span>
          ) : null}
        </span>
      </button>
      {isLiveJob(job) ? (
        <Button
          size="sm"
          variant="ghost"
          className="px-2 text-meta text-muted-foreground hover:text-destructive"
          onClick={() => void botActions.cancelJob(job)}
        >
          Cancel
        </Button>
      ) : (
        <Button
          size="sm"
          variant="ghost"
          className="gap-1 px-2 text-meta text-muted-foreground hover:text-foreground"
          onClick={() => void botActions.archiveJob(job)}
        >
          <Archive className="size-3" />
          Archive
        </Button>
      )}
    </li>
  );
}
