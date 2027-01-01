import { useEffect, useState } from "react";
import { useInstalledAdapters } from "@/hooks/useInstalledAdapters";
import { OrchestratorEditorDialog } from "./OrchestratorEditorDialog";
import { OrchestratorGateRequestDialog } from "./OrchestratorGateRequestDialog";
import { refreshOrchestrators, useOrchestratorsData } from "./useOrchestrators";

/** Open the New Orchestrator dialog, optionally pre-bound to a project. */
export function openNewOrchestrator(projectId = "") {
  window.dispatchEvent(new CustomEvent("qterm:new-orchestrator", { detail: { projectId } }));
}

/** Open the Hold Approval Gate dialog for an orchestrator. */
export function openHoldOrchestratorGate(orchestratorId: string, orchestratorTitle: string, askerSessionId: string) {
  window.dispatchEvent(
    new CustomEvent("qterm:hold-orchestrator-gate", { detail: { orchestratorId, orchestratorTitle, askerSessionId } })
  );
}

/** Mounted once in the shell to handle orchestrator creation and gate dialogs from any project row. */
export function OrchestratorDialogs() {
  const { roles } = useOrchestratorsData();
  const [editorProjectId, setEditorProjectId] = useState<string | null>(null);
  const [gateTarget, setGateTarget] = useState<{
    orchestratorId: string;
    orchestratorTitle: string;
    askerSessionId: string;
  } | null>(null);
  const { adapters, defaultAdapterId } = useInstalledAdapters(editorProjectId !== null, "crew");

  useEffect(() => {
    const onNew = (ev: Event) => {
      const detail = (ev as CustomEvent<{ projectId?: string }>).detail;
      setEditorProjectId(detail?.projectId || "");
    };
    const onGate = (ev: Event) => {
      const detail = (
        ev as CustomEvent<{ orchestratorId?: string; orchestratorTitle?: string; askerSessionId?: string }>
      ).detail;
      if (detail?.orchestratorId && detail?.askerSessionId) {
        setGateTarget({
          orchestratorId: detail.orchestratorId,
          orchestratorTitle: detail.orchestratorTitle || "Orchestrator",
          askerSessionId: detail.askerSessionId,
        });
      }
    };
    window.addEventListener("qterm:new-orchestrator", onNew);
    window.addEventListener("qterm:hold-orchestrator-gate", onGate);
    return () => {
      window.removeEventListener("qterm:new-orchestrator", onNew);
      window.removeEventListener("qterm:hold-orchestrator-gate", onGate);
    };
  }, []);

  return (
    <>
      <OrchestratorEditorDialog
        open={editorProjectId !== null}
        initialProjectId={editorProjectId ?? ""}
        adapters={adapters}
        defaultAdapterId={defaultAdapterId}
        roles={roles}
        onClose={() => setEditorProjectId(null)}
        onCreated={() => void refreshOrchestrators()}
      />
      <OrchestratorGateRequestDialog
        target={gateTarget}
        onClose={() => setGateTarget(null)}
        onCreated={() => void refreshOrchestrators()}
      />
    </>
  );
}
