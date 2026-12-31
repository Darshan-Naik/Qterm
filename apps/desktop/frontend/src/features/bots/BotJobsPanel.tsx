import { useState } from "react";
import { ChevronRight, CircleStop } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Reveal } from "@/components/ui/reveal";
import { CHEVRON_TURN } from "@/lib/motion";
import { focusSession } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { botActions } from "./botActions";
import { BotJobStripRow } from "./BotJobStripRow";
import { BotRunItem } from "./BotRunItem";
import { useBotLive } from "./useBotLive";

/**
 * Job strip docked above a bot's composer when the bot has active or recent
 * jobs. Open while something needs the user, otherwise one line, until they
 * choose. Open shows the worker beside the chat when the host can.
 */
export function BotJobsPanel({
  botId,
  botName,
  openWorkerId,
  onOpenWorker,
}: {
  botId: string;
  botName: string;
  /** The worker on show beside the chat. */
  openWorkerId?: string | null;
  /** Null puts away the one on show. */
  onOpenWorker?: (sessionId: string | null) => void;
}) {
  const { jobs, runs, live, needsYou } = useBotLive({ id: botId });
  const running = Math.max(0, live - needsYou);
  // What the user chose, and for which bot: another bot's strip starts afresh.
  const [chosen, setChosen] = useState<{ botId: string; open: boolean } | null>(null);
  const open = chosen?.botId === botId ? chosen.open : needsYou > 0;
  const total = jobs.length + runs.length;

  if (total === 0) return null;

  const openWorker = (sessionId: string) => {
    if (onOpenWorker) onOpenWorker(sessionId === openWorkerId ? null : sessionId);
    else void focusSession(sessionId, { mode: "preview" });
  };

  return (
    <div className="mx-auto w-full max-w-5xl shrink-0 px-2.5 pt-1 @md/chat-panel:px-6">
      <div className="rounded-lg border border-border/60 bg-muted/20">
      <div className="flex w-full items-center gap-2 px-3 py-1.5">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setChosen({ botId, open: !open })}
          className="flex min-w-0 flex-1 items-center gap-2 text-left text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronRight
            className={cn("size-3.5 shrink-0", CHEVRON_TURN, open && "rotate-90")}
          />
          <span className="font-medium text-foreground">Jobs</span>
          <div className="flex flex-wrap items-center gap-1.5">
            {running > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-status-running/12 px-2 py-0.5 text-meta font-medium text-status-running">
                <span className="size-1.5 animate-pulse rounded-full bg-status-running" />
                {running} running
              </span>
            ) : null}
            {needsYou > 0 ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-status-waiting/15 px-2 py-0.5 text-meta font-medium text-status-waiting">
                <span className="size-1.5 rounded-full bg-status-waiting" />
                {needsYou} {needsYou === 1 ? "needs you" : "need you"}
              </span>
            ) : null}
            {live === 0 ? (
              <span className="text-meta text-muted-foreground">
                {total === 1 ? "1 recent" : `${total} recent`}
              </span>
            ) : null}
          </div>
        </button>

        {live > 0 ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="gap-1 px-2 text-meta text-muted-foreground hover:text-destructive"
            onClick={() => void botActions.stopAll({ id: botId, name: botName })}
          >
            <CircleStop className="size-3" />
            Stop all
          </Button>
        ) : null}
      </div>

        <Reveal open={open} className="max-h-44 w-full overflow-y-auto px-2 pb-2">
          {runs.length > 0 ? (
            <ul className="mb-1.5 flex flex-col gap-0.5 rounded-md border border-border/50 bg-background/70 p-1">
              {runs.map((run) => (
                <BotRunItem key={run.sessionId} run={run} />
              ))}
            </ul>
          ) : null}
          {jobs.length > 0 ? (
            <ul className="divide-y divide-border/40 overflow-hidden rounded-md border border-border/50 bg-background/70">
              {jobs.map((job) => (
                <BotJobStripRow
                  key={job.id}
                  job={job}
                  shown={!!job.sessionId && job.sessionId === openWorkerId}
                  onOpen={openWorker}
                />
              ))}
            </ul>
          ) : null}
        </Reveal>
      </div>
    </div>
  );
}
