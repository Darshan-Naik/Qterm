import { landingSession } from "@/features/sidebar/projectBuckets";
import { isPanelTerminal } from "@/lib/terminalDrawerState";
import { collectSessionIds, uiStore } from "@/store/ui";
import { focusSession, setActiveScope } from "./sessions";

/** Makes a project the active one and shows the session the user was last in there. */
export async function goToProject(projectId: string) {
  await setActiveScope(projectId);
  const { sessions, splitTree, sessionActivityAt } = uiStore.get();
  const own = sessions.filter((s) => s.projectId === projectId && !isPanelTerminal(s) && !s.background);
  const landing = landingSession(own, new Set(collectSessionIds(splitTree)), sessionActivityAt);
  // One not open yet takes the preview tab, so going through projects doesn't pile up tabs.
  if (landing) await focusSession(landing.id, { mode: "preview" });
}
