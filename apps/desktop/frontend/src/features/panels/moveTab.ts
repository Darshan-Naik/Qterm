import { toast } from "sonner";
import { DiscardPanelWindow, HandOverText, OpenTabInMain, TakeHandedText } from "../../../wailsjs/go/main/App";
import { resolveFileTabAbsPath } from "@/features/files/open";
import { documents } from "@/features/files/documents";
import { receiveView, viewText } from "@/features/files/editorViewState";
import { errorMessage } from "@/lib/errorMessage";
import { openWorkspaceTab } from "@/lib/openWorkspaceTab";
import { detachTab } from "@/lib/panes";
import { panelTabTitle, parseFileTab, parsePanelTab } from "@/lib/panelTabs";
import { showTabWindow, tabWindowKey } from "@/lib/panelWindow";
import { parseWorkspaceTab } from "@/lib/workspaceTabs";
import { uiStore } from "@/store/ui";

// Moving a tab between the panes and a window of its own. Each window is a page
// with its own memory, so what a file's editor holds goes along through the app.

/** Leaves a file tab's text, saved or not, for the window it is going to. */
async function handOver(tabId: string) {
  const file = parseFileTab(tabId);
  if (!file) return;
  const absPath = resolveFileTabAbsPath(file);
  const draft = documents.draftOf(absPath);
  if (draft) await HandOverText(tabId, { ...draft, view: viewText(absPath) });
}

/** Picks up what came with a tab, for its editor to find. */
export async function receiveTab(tabId: string) {
  const file = parseFileTab(tabId);
  if (!file) return;
  const handed = await TakeHandedText(tabId);
  if (!handed.found) return;
  const absPath = resolveFileTabAbsPath(file);
  documents.receive(absPath, handed.draft);
  receiveView(absPath, handed.draft.view ?? "");
}

/** Moves a tab out of the panes into a window of its own. */
export async function undockTab(tabId: string) {
  const tab = parsePanelTab(tabId);
  if (!tab && !parseWorkspaceTab(tabId)) return;
  if (tab?.kind === "browser") {
    if (!tab.tabId) {
      toast.message("No page to open in a window");
      return;
    }
    const { popOutTab } = await import("@/features/browser/actions");
    popOutTab(tab.tabId);
    return;
  }
  const state = uiStore.get();
  const key = tabWindowKey(tabId);
  const root = state.projects.find((p) => p.id === tab?.projectId)?.path;
  try {
    await handOver(tabId);
    // An orchestrator's or a schedule's window takes its own name once it is up.
    await showTabWindow(tabId, tab ? panelTabTitle(tab, root) : "", state.tabStates[tabId]?.reveal);
  } catch (e) {
    void TakeHandedText(tabId).catch(() => undefined);
    toast.error(errorMessage(e, "Could not open the window"));
    return;
  }
  uiStore.set({ undockedPanels: { ...uiStore.get().undockedPanels, [key]: true } });
  if (tab?.kind === "file") documents.drop(resolveFileTabAbsPath(tab));
  await detachTab(tabId);
}

/** In the main window: another window asked for a tab, or gives one back. */
export async function openTabFromWindow(tabId: string, line: number, column: number) {
  const tab = parsePanelTab(tabId);
  if (!tab && !parseWorkspaceTab(tabId)) return;
  await receiveTab(tabId).catch(() => undefined);
  const projectId = tab ? tab.projectId : uiStore.get().workspaceTabProjects[tabId];
  openWorkspaceTab(tabId, projectId || null, {
    reveal: line > 0 ? { line, column: column || undefined, token: Date.now() } : undefined,
  });
}

/**
 * In a tab's own window, once it has closed: edits not saved go back to the
 * panes with their tab, so closing the window never loses them. `dock` gives
 * the tab back either way.
 */
export async function leaveTabWindow(tabId: string, dock: boolean) {
  const file = parseFileTab(tabId);
  const held = !!file && documents.isOnlyCopy(resolveFileTabAbsPath(file));
  if (held || dock) await handOver(tabId);
  if (held || dock) await OpenTabInMain(tabId, 0, 0);
  await DiscardPanelWindow(tabWindowKey(tabId));
}
