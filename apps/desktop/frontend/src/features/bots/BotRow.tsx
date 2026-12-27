import { useMemo } from "react";
import { ChevronRight } from "lucide-react";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import { ContextMenu, ContextMenuTrigger } from "@/components/ui/context-menu";
import { AutomationRow, type Automation } from "@/features/automations";
import { focusSession } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { BotListFace } from "./BotListFace";
import { BotRowMenu } from "./BotRowMenu";
import { BotWorkerRow } from "./BotWorkerRow";
import { useBotUnfolded } from "./foldedBots";
import { countBotJobs, isLiveJob, type BotJobData } from "./jobs";
import type { BotRowData } from "./types";

// Ended jobs kept in view under a bot, beside every live one. The rest are in
// its jobs strip.
const ENDED_WORKERS_SHOWN = 3;
const CHILD_INDENT = "pl-[42px]";

const count = (n: number, word: string) => (n > 0 ? `${n} ${n === 1 ? word : `${word}s`}` : "");

/** One bot: its row opens its chat, and its schedules and workers fold underneath. */
export function BotRow({
  bot,
  jobs,
  schedules,
  putAway,
  forceOpen,
  onEdit,
  onBubbleChange,
}: {
  bot: BotRowData;
  jobs: BotJobData[];
  schedules: Automation[];
  putAway: boolean;
  /** The search matched something under it. */
  forceOpen: boolean;
  onEdit: (bot: BotRowData) => void;
  onBubbleChange: () => void;
}) {
  const isActive = useUI((s) => !!bot.sessionId && s.focusedSessionId === bot.sessionId);
  const counts = useMemo(() => countBotJobs(jobs), [jobs]);
  const workers = useMemo(() => {
    const withSession = jobs.filter((j) => !!j.sessionId);
    return [
      ...withSession.filter(isLiveJob),
      ...withSession.filter((j) => !isLiveJob(j)).slice(0, ENDED_WORKERS_SHOWN),
    ];
  }, [jobs]);
  // One with schedules starts unfolded, so what runs by itself stays in sight.
  const [unfolded, toggle] = useBotUnfolded(bot.id, schedules.length > 0);
  const open = unfolded || forceOpen;
  const children = [count(schedules.length, "schedule"), count(workers.length, "worker")].filter(Boolean).join(", ");
  const needsYou = counts.needsYou > 0;
  const openBot = () => {
    if (bot.sessionId) void focusSession(bot.sessionId, { mode: "preview" });
  };

  return (
    <div className="min-w-0">
      <div className="group/bot relative">
        <ContextMenu>
          <ContextMenuTrigger asChild>
            <button
              type="button"
              data-nav-row=""
              onClick={openBot}
              title={bot.purpose ? `${bot.name}: ${bot.purpose}` : bot.name}
              className={cn(
                "flex min-h-8 w-full items-center gap-2 rounded-md px-3 py-1 text-left text-xs transition-colors",
                "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                children && "pr-8",
                isActive ? "bg-primary/10 font-medium text-foreground" : "text-foreground/85 hover:text-foreground"
              )}
            >
              <BotListFace bot={bot} sessionId={bot.sessionId} liveJobs={counts.live} needsYou={needsYou} />
              <span
                className={cn(
                  "min-w-0 flex-1 truncate leading-tight",
                  needsYou && "text-[color:var(--color-status-waiting)]"
                )}
              >
                {bot.name}
              </span>
              {needsYou ? (
                <span className="shrink-0 text-[10.5px] font-normal text-[color:var(--color-status-waiting)]">
                  needs you
                </span>
              ) : null}
            </button>
          </ContextMenuTrigger>
          <BotRowMenu
            bot={bot}
            liveJobs={counts.live}
            putAway={putAway}
            onOpen={openBot}
            onEdit={() => onEdit(bot)}
            onBubbleChange={onBubbleChange}
          />
        </ContextMenu>

        {children ? (
          <button
            type="button"
            tabIndex={-1}
            onClick={toggle}
            aria-expanded={open}
            aria-label={`${open ? "Hide" : "Show"} ${children}`}
            title={children}
            className="absolute right-1.5 top-1/2 flex size-5 -translate-y-1/2 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronRight className={cn("size-3.5 transition-transform duration-200", open && "rotate-90")} />
          </button>
        ) : null}
      </div>

      {children ? (
        <Collapsible open={open}>
          <CollapsibleContent>
            {schedules.map((automation) => (
              <AutomationRow key={automation.id} automation={automation} color={bot.color} className={CHILD_INDENT} />
            ))}
            {workers.map((job) => (
              <BotWorkerRow key={job.id} botName={bot.name} job={job} className={CHILD_INDENT} />
            ))}
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </div>
  );
}
