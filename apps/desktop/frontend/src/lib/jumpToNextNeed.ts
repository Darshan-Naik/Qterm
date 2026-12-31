import { toast } from "sonner";
import { openOrchestratorView } from "@/features/orchestrators";
import { orchestratorsSnapshot } from "@/features/orchestrators/useOrchestrators";
import { nextNeed, sessionsThatNeedYou, type Need, type NeedsInput } from "@/lib/nextNeedsYou";
import { requestPanelFocus } from "@/lib/panelFocus";
import { focusSession } from "@/lib/sessions";
import { orchestratorTabId } from "@/lib/workspaceTabs";
import { uiStore } from "@/store/ui";
import { ListBotJobs, ListBots } from "../../wailsjs/go/main/App";

/** Where the last press went: the tab it opened tells whether the user is still there. */
let last: { need: Need; tabId: string } | null = null;

/**
 * Goes to the next session that needs the user, anywhere in the app, with the
 * caret in its message box and never on an Allow button.
 */
export async function jumpToNextNeed(): Promise<void> {
  // Without them the jump still works; it only can't leave out a bot's own workers.
  const [bots, jobs] = await Promise.all([ListBots().catch(() => null), ListBotJobs().catch(() => null)]);
  const s = uiStore.get();
  const needs = sessionsThatNeedYou({
    sessions: s.sessions,
    states: s.sessionStates,
    activityAt: s.sessionActivityAt,
    orchestrators: orchestratorsSnapshot().orchestrators,
    bots: (bots ?? []) as NeedsInput["bots"],
    jobs: (jobs ?? []) as NeedsInput["jobs"],
  });
  const current = last && last.tabId === s.focusedSessionId ? last.need.sessionId : s.focusedSessionId;
  const need = nextNeed(needs, current, last?.need ?? null);
  if (!need) {
    last = null;
    toast.message("No sessions need you", { id: "next-need" });
    return;
  }
  const tabId = need.orchestratorId ? orchestratorTabId(need.orchestratorId) : need.sessionId;
  last = { need, tabId };
  if (need.orchestratorId) openOrchestratorView(need.orchestratorId);
  else await focusSession(need.sessionId, { mode: "preview" });
  requestPanelFocus(tabId, { force: true });
}
