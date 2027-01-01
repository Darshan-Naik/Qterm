import { useEffect } from "react";
import { EMPTY_WORKSPACE, requestPanelFocus } from "@/lib/panelFocus";
import { isTerminalDrawerPaneId } from "@/lib/terminalDrawerState";
import { uiStore, type UIState } from "@/store/ui";

type Front = Pick<UIState, "splitTree" | "focusedSessionId">;

const inFront = (s: Front) => (s.splitTree ? s.focusedSessionId : EMPTY_WORKSPACE);

/** Picking a tab, a session or a project leaves the caret where the next words go. */
export function FocusFollowsTab() {
  useEffect(() => {
    requestPanelFocus(inFront(uiStore.get()), { reason: "launch" });
    return uiStore.subscribe((s, prev) => {
      const cameBack = s.appMode !== prev.appMode && s.appMode === "workspace";
      if (inFront(s) === inFront(prev) && s.focusedPaneId === prev.focusedPaneId && !cameBack) return;
      // The bottom panel's shells see to themselves.
      if (s.focusedPaneId && isTerminalDrawerPaneId(s.focusedPaneId)) return;
      requestPanelFocus(inFront(s));
    });
  }, []);
  return null;
}
