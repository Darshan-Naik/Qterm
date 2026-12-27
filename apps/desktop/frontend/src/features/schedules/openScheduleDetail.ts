import { openWorkspaceTab } from "@/lib/openWorkspaceTab";
import { scheduleTabId } from "@/lib/workspaceTabs";

/** Opens a schedule's tab in its project's workspace, or focuses the one already open. */
export function openScheduleDetail(scheduleId: string, projectId = "") {
  const id = scheduleId.trim();
  if (!id) return;
  openWorkspaceTab(scheduleTabId(id), projectId);
}
