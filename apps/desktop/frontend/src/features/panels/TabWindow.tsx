import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { PanelLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { useUsagesPanelOpen } from "@/features/files/navigation";
import { PanelTabBody } from "@/features/panes/PanelTabBody";
import { useTabFocus } from "@/features/panes/useTabFocus";
import { useTrafficInsetVar } from "@/hooks/useTrafficInset";
import { requestPanelFocus } from "@/lib/panelFocus";
import { panelTabTitle, parsePanelTab } from "@/lib/panelTabs";
import { tabWindowKey } from "@/lib/panelWindow";
import { uiStore, useUI } from "@/store/ui";
import { ClosePanelWindow } from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { PanelWindowHeader } from "./PanelWindowHeader";
import { readPanelParams } from "./panelParams";
import { leaveTabWindow, receiveTab } from "./moveTab";
import { usePanelFind } from "./usePanelFind";
import { usePanelHydration } from "./usePanelHydration";

const UsagesPanel = lazy(() =>
  import("@/features/files/navigation/UsagesPanel").then((m) => ({ default: m.UsagesPanel }))
);

type OpenedPayload = { kind?: string; params?: Record<string, string> };

const params = readPanelParams();
const tabId = params.tab ?? "";
const tab = parsePanelTab(tabId);
const panelKey = tabWindowKey(tabId);

function goTo(place: Record<string, string>) {
  const line = Number(place.line);
  if (!(line > 0)) return;
  const reveal = { line, column: Number(place.column) || undefined, token: Date.now() };
  const { tabStates } = uiStore.get();
  uiStore.set({ tabStates: { ...tabStates, [tabId]: { ...tabStates[tabId], reveal } } });
}

/** A file, diff, review or pull request in a window of its own. */
export function TabWindow() {
  useTrafficInsetVar();
  usePanelHydration();
  usePanelFind(panelKey);
  const ready = useUI((s) => s.uiReady);
  const project = useUI((s) => s.projects.find((p) => p.id === tab?.projectId));
  const dirty = useUI((s) => !!s.tabStates[tabId]?.dirty);
  const [received, setReceived] = useState(false);
  const docking = useRef(false);
  const usagesOpen = useUsagesPanelOpen();
  const bodyRef = useRef<HTMLDivElement>(null);
  useTabFocus(tabId, bodyRef);
  useEffect(() => {
    if (received) requestPanelFocus(tabId, { reason: "launch" });
  }, [received]);

  // Where the file is on disk depends on its project, and its text may have
  // come along unsaved, so the editor waits for both.
  useEffect(() => {
    if (!ready) return;
    uiStore.set({ focusedSessionId: tabId });
    goTo(params);
    void receiveTab(tabId)
      .catch(() => undefined)
      .finally(() => setReceived(true));
  }, [ready]);

  useEffect(() => {
    // Asked for again elsewhere, perhaps at another place in it.
    const offOpened = EventsOn("panel:opened", (payload: OpenedPayload) => {
      if (payload?.kind === panelKey && payload.params) goTo(payload.params);
    });
    const offClosed = EventsOn("panel:closed", (payload: OpenedPayload) => {
      if (payload?.kind === panelKey) void leaveTabWindow(tabId, docking.current);
    });
    return () => {
      offOpened?.();
      offClosed?.();
    };
  }, []);

  const close = () => void ClosePanelWindow(panelKey);
  const title = tab ? panelTabTitle(tab, project?.path) : "Tab";

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-background text-foreground">
      <PanelWindowHeader title={dirty ? `${title} (edited)` : title} color={project?.color} onClose={close}>
        <WithTooltip label="Move to main window" side="bottom">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-7 text-muted-foreground titlebar-no-drag"
            aria-label="Move to main window"
            onClick={() => {
              docking.current = true;
              close();
            }}
          >
            <PanelLeft className="size-3.5" />
          </Button>
        </WithTooltip>
      </PanelWindowHeader>
      <div ref={bodyRef} className="min-h-0 min-w-0 flex-1 overflow-hidden">
        {received ? <PanelTabBody tabId={tabId} undocked /> : null}
      </div>
      {usagesOpen ? (
        <Suspense fallback={null}>
          <UsagesPanel />
        </Suspense>
      ) : null}
    </div>
  );
}
