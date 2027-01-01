import { CancelOrchestrator, PauseOrchestrator, ResumeOrchestrator, SetOrchestratorApprovalMode } from "../../../wailsjs/go/main/App";
import { toast } from "sonner";
import { confirm } from "@/lib/confirm";
import { errorMessage } from "@/lib/errorMessage";
import { refreshOrchestrators, type OrchestratorItem } from "./useOrchestrators";

type Ref = Pick<OrchestratorItem, "id" | "title">;

async function attempt(run: () => Promise<unknown>, fallback: string): Promise<void> {
  try {
    await run();
    await refreshOrchestrators();
  } catch (e) {
    toast.error(errorMessage(e, fallback));
  }
}

/** What steers an orchestrator, the same from its row and its view. */
export const orchestratorActions = {
  async pause(o: Ref) {
    const ok = await confirm({
      title: `Pause orchestrator "${o.title}"?`,
      description: "Every member is interrupted where it stands.",
      confirmLabel: "Pause orchestrator",
    });
    if (ok) await attempt(() => PauseOrchestrator(o.id), "Could not pause orchestrator");
  },
  resume: (o: Ref) => attempt(() => ResumeOrchestrator(o.id), "Could not resume orchestrator"),
  async cancel(o: Ref) {
    const ok = await confirm({
      title: `Cancel orchestrator "${o.title}"?`,
      description: "Every member stops and is released.",
      confirmLabel: "Cancel orchestrator",
      destructive: true,
    });
    if (ok) await attempt(() => CancelOrchestrator(o.id), "Could not cancel orchestrator");
  },
  setGated: (o: Ref, gated: boolean) =>
    attempt(() => SetOrchestratorApprovalMode(o.id, gated ? "gated" : "autonomous"), "Could not change approval mode"),
};
