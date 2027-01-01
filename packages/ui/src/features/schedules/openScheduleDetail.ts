import { openWorkspaceTab } from "@/lib/openWorkspaceTab";
import { scheduleTabId } from "@/lib/workspaceTabs";
import { uiStore } from "@/store/ui";
import type { Schedule } from "./types";

/**
 * Opens a schedule's tab in its project's workspace, or focuses the one already
 * open. One that runs in a bot's chat is the bot's, and leaves the active
 * project as it was.
 */
export function openScheduleDetail(schedule: Pick<Schedule, "id" | "projectId" | "sessionMode" | "sessionId">) {
  const inBotChat =
    schedule.sessionMode === "same" && !!uiStore.get().sessions.find((s) => s.id === schedule.sessionId)?.botId;
  openWorkspaceTab(scheduleTabId(schedule.id), inBotChat ? null : schedule.projectId || "");
}
