import { useCallback, useEffect, useMemo, useState } from "react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import type { Automation } from "@/features/automations";
import { ListPutAwayBots } from "@/features/bot-overlay";
import { useReportSidebarHit, useSidebarQuery } from "@/features/sidebar/SidebarFilter";
import { textMatchesQuery } from "@/features/sidebar/sidebarQuery";
import { cn } from "@/lib/utils";
import { invalidateBots, useAutomations, useBotJobs, useBots } from "@/queries";
import { BotEditorDialog, type BotEditorTarget } from "./BotEditorDialog";
import { BotRow } from "./BotRow";
import { botJobsOf, type BotJobData } from "./jobs";
import { botSchedulesOf } from "./schedules";
import type { BotRowData } from "./types";

/** Bots listed above projects, each with its schedules and workers folded underneath. */
export function BotsSection() {
  const { data: botsData } = useBots();
  const { data: jobsData } = useBotJobs();
  const { data: automationsData } = useAutomations();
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
    window.addEventListener("qterm:new-bot", onNewBot);
    return () => {
      for (const off of offs) off?.();
      window.removeEventListener("qterm:new-bot", onNewBot);
    };
  }, [loadPutAway]);

  const rows = useMemo(() => {
    const jobs = (jobsData as BotJobData[] | undefined) ?? [];
    const automations = (automationsData as Automation[] | undefined) ?? [];
    return ((botsData as BotRowData[] | undefined) ?? []).map((bot) => ({
      bot,
      jobs: botJobsOf(jobs, bot.id),
      schedules: botSchedulesOf(automations, bot.sessionId),
    }));
  }, [botsData, jobsData, automationsData]);

  const query = useSidebarQuery();
  const shown = useMemo(() => {
    if (!query) return rows.map((row) => ({ ...row, childMatch: false }));
    return rows
      .map((row) => ({
        ...row,
        childMatch:
          row.schedules.some((a) => textMatchesQuery(a.name, query)) ||
          row.jobs.some((j) => textMatchesQuery(j.title, query)),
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
          <div className="select-none px-2 pb-0.5 pt-1 text-[8.5px] font-medium uppercase tracking-wider text-muted-foreground/45">
            Bots
          </div>
          <div className="flex max-h-[32vh] min-w-0 flex-col gap-0.5 overflow-y-auto">
            {shown.map(({ bot, jobs, schedules, childMatch }) => (
              <BotRow
                key={bot.id}
                bot={bot}
                jobs={jobs}
                schedules={schedules}
                putAway={putAwayIds.has(bot.id)}
                forceOpen={childMatch}
                onEdit={(target) => setEditor({ mode: "edit", bot: target })}
                onBubbleChange={loadPutAway}
              />
            ))}
          </div>
        </>
      ) : null}

      <BotEditorDialog target={editor} onClose={() => setEditor(null)} onSaved={invalidateBots} />
    </div>
  );
}
