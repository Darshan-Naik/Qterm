import { OrchestratorView } from "./OrchestratorView";
import { useOrchestratorsData } from "./useOrchestrators";

/** An orchestrator's tab body, resolved from the live orchestrator list. */
export function OrchestratorTab({ orchestratorId, paneId }: { orchestratorId: string; paneId: string }) {
  const { orchestrators, loaded } = useOrchestratorsData();
  const orchestrator = orchestrators.find((t) => t.id === orchestratorId);
  if (!orchestrator) {
    return (
      <div className="flex size-full items-center justify-center bg-panel text-[12.5px] text-muted-foreground">
        {loaded ? "This orchestrator is gone." : null}
      </div>
    );
  }
  return <OrchestratorView orchestrator={orchestrator} paneId={paneId} />;
}
