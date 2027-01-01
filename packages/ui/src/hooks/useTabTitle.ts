import { useNewChatKind } from "@/features/new-chat/newChatDraft";
import { NEW_CHAT_TITLES } from "@/features/new-chat/newChatMemory";
import { isNewChatTab } from "@/features/new-chat/newChatTab";
import { useOrchestratorsData } from "@/features/orchestrators/useOrchestrators";
import { parseWorkspaceTab } from "@/lib/workspaceTabs";
import { panelTabTitle, parsePanelTab } from "@/lib/panelTabs";
import { useSchedules } from "@/queries";
import { useUI } from "@/store/ui";

/** The name of a tab that isn't a session, or "" for one that is. */
export function useTabTitle(tabId: string | null): string {
  const { orchestrators } = useOrchestratorsData();
  const { data: schedules } = useSchedules();
  const newChatKind = useNewChatKind();
  const projectPath = useUI((s) => s.projects.find((p) => p.id === parsePanelTab(tabId)?.projectId)?.path);
  if (isNewChatTab(tabId)) return NEW_CHAT_TITLES[newChatKind];
  const tab = parseWorkspaceTab(tabId);
  const panel = parsePanelTab(tabId);
  if (panel) return panelTabTitle(panel, projectPath);
  if (tab?.kind === "orchestrator") return orchestrators.find((t) => t.id === tab.id)?.title || "Orchestrator";
  if (tab?.kind === "schedule") return (schedules ?? []).find((a) => a.id === tab.id)?.name || "Schedule";
  return "";
}
