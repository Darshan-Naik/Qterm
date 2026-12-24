import { isNewChatTab } from "@/features/new-chat/newChatTab";
import { useOrchestratorsData } from "@/features/orchestrators/useOrchestrators";
import { parseWorkspaceTab } from "@/lib/workspaceTabs";
import { useAutomations } from "@/queries";

/** The name of a tab that isn't a session, or "" for one that is. */
export function useTabTitle(tabId: string | null): string {
  const { orchestrators } = useOrchestratorsData();
  const { data: automations } = useAutomations();
  if (isNewChatTab(tabId)) return "New";
  const tab = parseWorkspaceTab(tabId);
  if (tab?.kind === "orchestrator") return orchestrators.find((t) => t.id === tab.id)?.title || "Orchestrator";
  if (tab?.kind === "automation") return (automations ?? []).find((a) => a.id === tab.id)?.name || "Automation";
  return "";
}
