import { firstSessionIn, restorableWorkspaceTabs } from "@/lib/sessions";
import { restoredTabs, tabsToKeep, type RestartTabs } from "@/lib/restartTabs";
import { saveDrawerLayouts } from "@/lib/terminalPanel";
import { uiStore } from "@/store/ui";
import { KeepTabsForRestart, SetFocusedSession, TabsAfterRestart } from "../../wailsjs/go/main/App";
import { EventsOn } from "../../wailsjs/runtime/runtime";

/** Hand over what is open when the app says it is about to restart into an update. */
export function keepTabsForRestart(): () => void {
  const off = EventsOn("app:restarting", () => {
    void KeepTabsForRestart(JSON.stringify(tabsToKeep(uiStore.get()))).catch(() => undefined);
  });
  return () => off?.();
}

/** Put the tabs back after such a restart. Does nothing on any other launch. */
export async function restoreTabsAfterRestart(): Promise<void> {
  const raw = await TabsAfterRestart().catch(() => "");
  if (!raw) return;
  const live = new Set(uiStore.get().sessions.map((s) => s.id));
  let tree: RestartTabs["splitTree"] = null;
  try {
    tree = (JSON.parse(raw) as Partial<RestartTabs>).splitTree ?? null;
  } catch {
    return;
  }
  for (const id of await restorableWorkspaceTabs(tree)) live.add(id);
  const tabs = restoredTabs(raw, live);
  if (!tabs) return;
  uiStore.set({ ...tabs, lastSessionId: firstSessionIn(tabs.splitTree ?? null) });
  saveDrawerLayouts();
  if (tabs.focusedSessionId) void SetFocusedSession(tabs.focusedSessionId);
}
