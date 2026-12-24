import { useMemo } from "react";
import { botOfAutomation, bySchedule } from "@/features/bots/schedules";
import { useAutomations, useBots } from "@/queries";
import { useUI } from "@/store/ui";
import { rowAutomations } from "./automationRows";
import type { Automation } from "./types";

/** The automations the sidebar lists on rows of their own, every project's. A bot's are under the bot. */
export function useSidebarAutomations(): Automation[] {
  const { data } = useAutomations();
  const { data: bots } = useBots();
  // A string, so the answer stays equal while only a session's name or state changes.
  const liveIds = useUI((s) => s.sessions.map((x) => x.id).join("\0"));
  return useMemo(
    () =>
      rowAutomations((data as Automation[] | undefined) ?? [], new Set(liveIds.split("\0")))
        .filter((a) => !botOfAutomation(bots ?? [], a))
        .sort(bySchedule),
    [data, bots, liveIds]
  );
}
