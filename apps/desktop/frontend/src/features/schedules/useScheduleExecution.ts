import { useRef } from "react";
import { ResolveScheduleExecution } from "../../../wailsjs/go/main/App";
import { useQueryWhen } from "@/queries/useQueryWhen";
import type { Schedule, ScheduleExecution } from "./types";

export type ScheduleTarget = Pick<Schedule, "adapterId" | "sessionMode" | "sessionId" | "chat">;

/**
 * What a schedule being set up would really run with, mode included. Main works
 * it out as it does for a run; a saved schedule carries it (`runsWith`).
 */
export function useScheduleExecution(target: ScheduleTarget, enabled = true): ScheduleExecution | null {
  const { data } = useQueryWhen(["schedule-execution", JSON.stringify(target)], {
    fetcher: async () => (await ResolveScheduleExecution(target as never)) as ScheduleExecution,
    enabled,
    staleTime: 1_000,
    persist: false,
    refetchOnSubscribe: "always",
  });
  // The last answer until the next is in, so what shows it doesn't blink with each pick.
  const last = useRef<ScheduleExecution | null>(null);
  if (data) last.current = data as ScheduleExecution;
  return last.current;
}
