import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { toast } from "sonner";
import { ListBots } from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import type { Schedule } from "@/features/schedules";
import { ListPutAwayBots } from "@/features/bot-overlay";
import { useReportSidebarHit, useSidebarQuery } from "@/features/sidebar/SidebarFilter";
import { textMatchesQuery } from "@/features/sidebar/sidebarQuery";
import { useOrchestratorsData } from "@/features/orchestrators/useOrchestrators";
import { errorMessage } from "@/lib/errorMessage";
import { fold } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { invalidateBots, useSchedules, useBotJobs, useBots } from "@/queries";
import { useUI } from "@/store/ui";
import { BotEditorDialog, type BotEditorTarget } from "./BotEditorDialog";
import { BotRow } from "./BotRow";
import type { BotJobData } from "./jobs";
import { botRunsOf } from "./runs";
import { botSchedulesOf } from "./schedules";
import type { BotRowData } from "./types";

/** Bots listed above projects, each with its schedules and workers folded underneath. */
export function BotsSection() {
  const { data: botsData } = useBots();
  const { data: jobsData } = useBotJobs();
  const { data: schedulesData } = useSchedules();
  const sessions = useUI((s) => s.sessions);
  const { orchestrators } = useOrchestratorsData();
  const [editor, setEditor] = useState<BotEditorTarget | null>(null);
  const [putAwayIds, setPutAwayIds] = useState<Set<string>>(() => new Set());

  const loadPutAway = useCallback(() => {
    void ListPutAwayBots()
      .then((ids) => setPutAwayIds(new Set(ids || [])))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadPutAway();
    const offs = [EventsOn("bots:changed", loadPutAway), EventsOn("bot-overlay:changed", loadPutAway)];
    const onNewBot = () => setEditor({ mode: "new" });
    // The editor starts from the bot as it is now, not as this list last had it.
    const onEditBot = (e: Event) => {
      const { botId } = (e as CustomEvent<{ botId: string }>).detail;
      void ListBots()
        .then((bots) => {
          const bot = (bots as BotRowData[] | null)?.find((b) => b.id === botId);
          if (bot) setEditor({ mode: "edit", bot });
        })
        .catch((err) => toast.error(errorMessage(err, "Could not open the bot")));
    };
    window.addEventListener("qterm:new-bot", onNewBot);
    window.addEventListener("qterm:edit-bot", onEditBot);
    return () => {
      for (const off of offs) off?.();
      window.removeEventListener("qterm:new-bot", onNewBot);
      window.removeEventListener("qterm:edit-bot", onEditBot);
    };
  }, [loadPutAway]);

  const rows = useMemo(() => {
    const jobs = (jobsData as BotJobData[] | undefined) ?? [];
    const schedules = (schedulesData as Schedule[] | undefined) ?? [];
    return ((botsData as BotRowData[] | undefined) ?? []).map((bot) => ({
      bot,
      titles: [
        ...jobs.filter((j) => j.botId === bot.id).map((j) => j.title),
        ...botRunsOf(sessions, orchestrators, bot.id).map((run) => run.name),
      ],
      schedules: botSchedulesOf(schedules, bot.sessionId),
    }));
  }, [botsData, jobsData, schedulesData, sessions, orchestrators]);

  const query = useSidebarQuery();
  const shown = useMemo(() => {
    if (!query) return rows.map((row) => ({ ...row, childMatch: false }));
    return rows
      .map((row) => ({
        ...row,
        childMatch:
          row.schedules.some((a) => textMatchesQuery(a.name, query)) ||
          row.titles.some((title) => textMatchesQuery(title, query)),
      }))
      .filter(
        ({ bot, childMatch }) =>
          childMatch || textMatchesQuery(bot.name, query) || textMatchesQuery(bot.purpose, query)
      );
  }, [rows, query]);
  useReportSidebarHit("bots", shown.length > 0);

  return (
    <div className={cn("min-w-0", shown.length > 0 && "border-b border-border/60 pb-1")}>
      {shown.length > 0 ? (
        <>
          <div className="select-none px-2 pb-0.5 pt-1 text-micro font-medium uppercase tracking-wider text-muted-foreground/70">
            Bots
          </div>
          <div className="flex max-h-[32vh] min-w-0 flex-col gap-0.5 overflow-y-auto">
            {/* A bot made or deleted folds in and out; a search swaps at once. */}
            <AnimatePresence initial={false}>
              {shown.map(({ bot, schedules, childMatch }) => (
                <motion.div key={bot.id} {...(query ? {} : fold)} className="shrink-0 overflow-hidden">
                  <BotRow
                    bot={bot}
                    schedules={schedules}
                    putAway={putAwayIds.has(bot.id)}
                    forceOpen={childMatch}
                    onEdit={(target) => setEditor({ mode: "edit", bot: target })}
                    onBubbleChange={loadPutAway}
                  />
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </>
      ) : null}

      <BotEditorDialog target={editor} onClose={() => setEditor(null)} onSaved={invalidateBots} />
    </div>
  );
}
