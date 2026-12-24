import { useMemo } from "react";
import { botOfAutomation, bySchedule } from "@/features/bots/schedules";
import { useAutomations, useBots } from "@/queries";
import type { Automation } from "./types";

/**
 * The automations the sidebar lists on rows of their own, every project's:
 * soonest first, paused last. Archived ones are in the archive, a bot's under the bot.
 */
export function useSidebarAutomations(): Automation[] {
  const { data } = useAutomations();
  const { data: bots } = useBots();
  return useMemo(
    () =>
      ((data as Automation[] | undefined) ?? [])
        .filter((a) => !a.archivedAt && !botOfAutomation(bots ?? [], a))
        .sort(bySchedule),
    [data, bots]
  );
}
