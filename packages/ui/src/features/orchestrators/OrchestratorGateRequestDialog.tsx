import { useEffect, useState } from "react";
import { toast } from "sonner";
import { RequestOrchestratorGate } from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

export function OrchestratorGateRequestDialog({
  target,
  onClose,
  onCreated,
}: {
  target: { orchestratorId: string; orchestratorTitle: string; askerSessionId: string } | null;
  onClose: () => void;
  onCreated: () => void;
}) {
  const [summary, setSummary] = useState("Ready to proceed?");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!target) return;
    setSummary("Ready to proceed?");
    setBusy(false);
  }, [target]);

  const submit = async () => {
    if (!target || !summary.trim() || busy) return;
    setBusy(true);
    try {
      await RequestOrchestratorGate(target.orchestratorId, target.askerSessionId, "checkpoint", summary.trim());
      onCreated();
      onClose();
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not create gate"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={target !== null} onOpenChange={(next) => (!next ? onClose() : undefined)}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Hold approval gate</DialogTitle>
          <DialogDescription>
            Pause {target?.orchestratorTitle || "this orchestrator"} at a checkpoint until you approve or reject.
          </DialogDescription>
        </DialogHeader>
        <form className="contents"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <DialogBody className="space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">What needs approval?</span>
              <Input
                autoFocus
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Ready to proceed?"
              />
            </label>
          </DialogBody>
          <DialogFooter>
            <Button size="sm" type="button" variant="ghost" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
            <Button size="sm" type="submit" disabled={!summary.trim() || busy}>
              {busy ? "Holding…" : "Hold gate"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
