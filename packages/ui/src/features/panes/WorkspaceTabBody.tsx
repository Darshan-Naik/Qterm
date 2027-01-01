import { lazy, Suspense } from "react";
import type { WorkspaceTab } from "@/lib/workspaceTabs";

// Each loads the first time one is shown.
const OrchestratorTab = lazy(() =>
  import("@/features/orchestrators/OrchestratorTab").then((m) => ({ default: m.OrchestratorTab }))
);
const ScheduleTab = lazy(() => import("@/features/schedules/ScheduleTab").then((m) => ({ default: m.ScheduleTab })));

/** What an orchestrator's or a schedule's tab shows, in a pane or in a window of its own. */
export function WorkspaceTabBody({ tab, paneId }: { tab: WorkspaceTab; paneId: string }) {
  return (
    <Suspense fallback={<div className="size-full bg-panel" />}>
      {tab.kind === "orchestrator" ? (
        <OrchestratorTab key={tab.id} orchestratorId={tab.id} paneId={paneId} />
      ) : (
        <ScheduleTab key={tab.id} scheduleId={tab.id} paneId={paneId} />
      )}
    </Suspense>
  );
}
