import { openWorkspaceTab } from "@/lib/openWorkspaceTab";
import { automationTabId } from "@/lib/workspaceTabs";

/** Opens an automation's tab in its project's workspace, or focuses the one already open. */
export function openAutomationDetail(automationId: string, projectId = "") {
  const id = automationId.trim();
  if (!id) return;
  openWorkspaceTab(automationTabId(id), projectId);
}
