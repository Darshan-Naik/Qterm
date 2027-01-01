import { inMacApp } from "@/engine/link";
import { lazy, Suspense } from "react";
import { FilePanel } from "@/features/files/FilePanel";
import { undockTab } from "@/features/panels/moveTab";
import { closeWorkspaceTab } from "@/lib/openWorkspaceTab";
import { parsePanelTab, type PanelTab } from "@/lib/panelTabs";
import { isUnbound } from "@/lib/sessions";
import { uiStore, useUI } from "@/store/ui";

// Each loads the first time one is shown, so the workspace paints without them.
const DiffPanel = lazy(() => import("@/features/diff/DiffPanel").then((m) => ({ default: m.DiffPanel })));
const ChangesReviewPanel = lazy(() =>
  import("@/features/review/ChangesReviewPanel").then((m) => ({ default: m.ChangesReviewPanel }))
);
const PullRequestPanel = lazy(() =>
  import("@/features/pull-request/PullRequestPanel").then((m) => ({ default: m.PullRequestPanel }))
);
const BrowserPanel = lazy(() =>
  import("@/features/browser/BrowserPanel").then((m) => ({ default: m.BrowserPanel }))
);

/**
 * What a file, diff, review or pull request tab shows, in a pane or in a
 * window of its own. `shown` is false while another tab of its pane is in front.
 */
export function PanelTabBody({
  paneId,
  tabId,
  shown = true,
  undocked = false,
}: {
  paneId?: string;
  tabId: string;
  shown?: boolean;
  undocked?: boolean;
}) {
  const tab = parsePanelTab(tabId);
  const projectGone = useUI(
    (s) =>
      !!tab?.projectId &&
      !isUnbound(tab.projectId) &&
      s.uiReady &&
      !tab.repoPath &&
      !s.projects.some((p) => p.id === tab.projectId)
  );
  if (!tab || (projectGone && tab.kind !== "file")) {
    return (
      <div className="flex size-full items-center justify-center bg-panel text-sm text-muted-foreground">
        This project is gone.
      </div>
    );
  }
  return (
    <Suspense fallback={<div className="size-full bg-panel" />}>
      <Panel paneId={paneId} tabId={tabId} tab={tab} shown={shown} undocked={undocked} />
    </Suspense>
  );
}

function Panel({
  paneId,
  tabId,
  tab,
  shown,
  undocked,
}: {
  paneId?: string;
  tabId: string;
  tab: PanelTab;
  shown: boolean;
  undocked: boolean;
}) {
  const isFront = () => uiStore.get().focusedSessionId === tabId;
  const onOpenWindow = undocked || !inMacApp() ? undefined : () => void undockTab(tabId);
  switch (tab.kind) {
    case "file":
      return <FilePanel tabId={tabId} tab={tab} shown={shown} />;
    case "diff":
      return <DiffPanel {...tab} tabId={tabId} shown={shown} isFront={isFront} onOpenWindow={onOpenWindow} />;
    case "review":
      return (
        <ChangesReviewPanel
          projectId={tab.projectId}
          repoPath={tab.repoPath}
          shown={shown}
          isFront={isFront}
          onOpenWindow={onOpenWindow}
        />
      );
    case "pull-request":
      return (
        <PullRequestPanel
          projectId={tab.projectId}
          path={tab.repoPath}
          number={tab.number}
          shown={shown}
          isFront={isFront}
          onOpenWindow={onOpenWindow}
        />
      );
    case "browser":
      return (
        <BrowserPanel
          embedded
          paneId={paneId}
          projectId={tab.projectId}
          tabId={tab.tabId}
          panelTabId={tabId}
          shown={shown}
          undocked={undocked}
          onClose={() => closeWorkspaceTab(tabId)}
        />
      );
  }
}
