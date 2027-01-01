import { useMemo } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronRight } from "lucide-react";
import { ContextMenu, ContextMenuTrigger } from "@/components/ui/context-menu";
import { ScheduleRow, type Schedule } from "@/features/schedules";
import { CHEVRON_TURN, fold } from "@/lib/motion";
import { focusSession } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { BotFace } from "./BotFace";
import { botPoseLabel, poseNeedsUser } from "./botPose";
import { BotRowMenu } from "./BotRowMenu";
import { BotRunRow } from "./BotRunRow";
import { BotUnread } from "./BotUnread";
import { BotWorkerRow } from "./BotWorkerRow";
import { useBotUnfolded } from "./foldedBots";
import { isLiveJob } from "./jobs";
import type { BotRowData } from "./types";
import { useBotLive } from "./useBotLive";

// Ended jobs kept in view under a bot, beside every live one. The rest are in
// its jobs strip.
const ENDED_WORKERS_SHOWN = 3;
const CHILD_INDENT = "pl-[42px]";

const count = (n: number, word: string) => (n > 0 ? `${n} ${n === 1 ? word : `${word}s`}` : "");

/** One bot: its row opens its chat, and its schedules, what it runs in projects and its workers fold underneath. */
export function BotRow({
  bot,
  schedules,
  putAway,
  forceOpen,
  onEdit,
  onBubbleChange,
}: {
  bot: BotRowData;
  schedules: Schedule[];
  putAway: boolean;
  /** The search matched something under it. */
  forceOpen: boolean;
  onEdit: (bot: BotRowData) => void;
  onBubbleChange: () => void;
}) {
  const isActive = useUI((s) => !!bot.sessionId && s.focusedSessionId === bot.sessionId);
  const { jobs, runs, live, needsYou, pose } = useBotLive(bot);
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
  const children = [
    count(schedules.length, "schedule"),
    runs.length > 0 ? `${runs.length} in projects` : "",
    count(workers.length, "worker"),
  ]
    .filter(Boolean)
    .join(", ");
  const wantsUser = poseNeedsUser(pose);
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
              onKeyDown={(e) => {
                if (!children) return;
                if (e.key === "ArrowRight" && !open) {
                  e.preventDefault();
                  toggle();
                } else if (e.key === "ArrowLeft" && open && !forceOpen) {
                  e.preventDefault();
                  toggle();
                }
              }}
              title={[bot.name, bot.purpose, botPoseLabel(pose, { live, needsYou })].filter(Boolean).join(" · ")}
              className={cn(
                "flex min-h-8 w-full items-center gap-2 rounded-md px-3 py-1 text-left text-xs transition-colors",
                "outline-none focus-ring-inset",
                children && "pr-8",
                isActive
                  ? "bg-primary/10 font-medium text-foreground"
                  : "text-foreground/85 hover:bg-hover hover:text-foreground"
              )}
            >
              <BotFace bot={bot} pose={pose} size={22} />
              <span
                className={cn(
                  "min-w-0 flex-1 truncate leading-tight",
                  wantsUser && "text-status-waiting"
                )}
              >
                {bot.name}
              </span>
              {wantsUser ? (
                <span className="shrink-0 text-meta font-normal text-status-waiting">
                  needs you
                </span>
              ) : null}
              <BotUnread count={bot.unread} />
            </button>
          </ContextMenuTrigger>
          <BotRowMenu
            bot={bot}
            liveJobs={live}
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
            className="absolute right-1.5 top-1/2 flex size-5 -translate-y-1/2 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-ring"
          >
            <ChevronRight className={cn("size-3.5", CHEVRON_TURN, open && "rotate-90")} />
          </button>
        ) : null}
      </div>

      <AnimatePresence initial={false}>
        {children && open ? (
          <motion.div key="children" {...fold} className="overflow-hidden">
            {/* Each comes and goes on its own too, so the ones around it slide. */}
            <AnimatePresence initial={false}>
              {schedules.map((schedule) => (
                <motion.div key={`schedule:${schedule.id}`} {...fold} className="overflow-hidden">
                  <ScheduleRow schedule={schedule} color={bot.color} className={CHILD_INDENT} />
                </motion.div>
              ))}
              {runs.map((run) => (
                <motion.div key={`run:${run.sessionId}`} {...fold} className="overflow-hidden">
                  <BotRunRow run={run} className={CHILD_INDENT} />
                </motion.div>
              ))}
              {workers.map((job) => (
                <motion.div key={`job:${job.id}`} {...fold} className="overflow-hidden">
                  <BotWorkerRow botName={bot.name} job={job} className={CHILD_INDENT} />
                </motion.div>
              ))}
            </AnimatePresence>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
