import { useMemo } from "react";
import type { BotRowData } from "@/features/bots/types";
import { useOrchestratorsData } from "@/features/orchestrators/useOrchestrators";
import type { Schedule } from "@/features/schedules/types";
import type { BotSpace } from "@/lib/botSpace";
import { useBots, useSchedules } from "@/queries";
import { useUI } from "@/store/ui";

/** What it takes to tell whose space a tab is in (lib/botSpace). */
export function useBotSpace(): BotSpace<BotRowData> {
  const { data: bots } = useBots();
  const { orchestrators: teams } = useOrchestratorsData();
  const { data: schedules } = useSchedules();
  const sessions = useUI((s) => s.sessions);
  return useMemo(
    () => ({
      bots: (bots as BotRowData[] | undefined) ?? [],
      teams,
      schedules: (schedules as Schedule[] | undefined) ?? [],
      sessions,
    }),
    [bots, teams, schedules, sessions]
  );
}
