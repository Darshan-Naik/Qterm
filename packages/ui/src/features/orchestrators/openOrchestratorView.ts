import { openWorkspaceTab } from "@/lib/openWorkspaceTab";
import { orchestratorTabId } from "@/lib/workspaceTabs";
import { orchestratorsSnapshot } from "./useOrchestrators";

/** Opens an orchestrator's tab in its project's workspace, or focuses the one already open. */
export function openOrchestratorView(orchestratorId: string, projectId?: string) {
  const id = orchestratorId.trim();
  if (!id) return;
  const known = orchestratorsSnapshot().orchestrators.find((t) => t.id === id);
  // One a bot keeps to itself leaves the active project as it was.
  openWorkspaceTab(orchestratorTabId(id), known?.keptBy ? null : (projectId ?? known?.projectId ?? ""));
}
