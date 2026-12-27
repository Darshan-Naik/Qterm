import { useMemo } from "react";
import { botOfSchedule, bySchedule } from "@/features/bots/schedules";
import { useSchedules, useBots } from "@/queries";
import type { Schedule } from "./types";

/**
 * The schedules the sidebar lists on rows of their own, every project's:
 * soonest first, paused last. Archived ones are in the archive, a bot's under the bot.
 */
export function useSidebarSchedules(): Schedule[] {
  const { data } = useSchedules();
  const { data: bots } = useBots();
  return useMemo(
    () =>
      ((data as Schedule[] | undefined) ?? [])
        .filter((a) => !a.archivedAt && !botOfSchedule(bots ?? [], a))
        .sort(bySchedule),
    [data, bots]
  );
}
