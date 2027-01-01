import { useMemo, useState } from "react";
import { ArchiveRestore, ChevronRight } from "lucide-react";
import { Reveal } from "@/components/ui/reveal";
import { botActions } from "@/features/bots";
import { formatAge } from "@/features/sidebar/sidebarStatus";
import { CHEVRON_TURN } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { useArchivedBotJobs } from "@/queries";
import { textButton } from "./styles";

/** Jobs put away, folded until asked for. Clicking one brings it back. */
export function ArchivedBotJobs({
  botId,
  onRestored,
}: {
  botId: string;
  onRestored: (sessionId: string) => void;
}) {
  const { data } = useArchivedBotJobs();
  const [open, setOpen] = useState(false);
  const jobs = useMemo(() => (data ?? []).filter((job) => job.botId === botId), [data, botId]);
  if (jobs.length === 0) return null;
  const now = Date.now();
  const restore = async (jobId: string) => {
    const sessionId = await botActions.restoreJob(jobId);
    if (sessionId) onRestored(sessionId);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className={cn(textButton, "-mx-1.5 mt-1 inline-flex items-center gap-1 self-start text-muted-foreground")}
      >
        <ChevronRight className={cn("size-3", CHEVRON_TURN, open && "rotate-90")} />
        {jobs.length} archived
      </button>
      <Reveal open={open}>
        <ul className="-mx-1.5 flex max-h-64 flex-col overflow-y-auto">
          {jobs.map((job) => (
            <li key={job.id}>
              <button
                type="button"
                onClick={() => void restore(job.id)}
                title="Restore and open"
                className="group/row flex w-full items-center gap-1.5 rounded-md px-1.5 py-1 text-left text-xs text-muted-foreground hover:bg-hover hover:text-foreground"
              >
                <span className="min-w-0 flex-1 truncate">{job.title || "Job"}</span>
                <span className="shrink-0 text-micro tabular-nums group-hover/row:hidden pointer-coarse:hidden">
                  {formatAge(job.archivedAt, now)}
                </span>
                <ArchiveRestore className="hidden size-3 shrink-0 group-hover/row:block pointer-coarse:block" />
              </button>
            </li>
          ))}
        </ul>
      </Reveal>
    </>
  );
}
