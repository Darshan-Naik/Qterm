import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { uiStore, useUI } from "@/store/ui";
import { StartAppUpdateDownload } from "../../../wailsjs/go/main/App";
import { BrowserOpenURL } from "../../../wailsjs/runtime/runtime";
import {
  applyReadyAppUpdate,
  closeUpdateDialog,
  loadUpdateRiskWarning,
  remindLaterAppUpdate,
  subscribeUpdateDialog,
} from "./checkAppUpdate";
import {
  closeUpdateLabel,
  downloadPercent,
  remindLaterLabel,
  updateDialogCopy,
} from "./updateInstallWarning";

export function UpdateDialog() {
  const [open, setOpen] = useState(false);
  const available = useUI((s) => s.appUpdate?.available ?? false);
  const version = useUI((s) => s.appUpdate?.latestVersion ?? "");
  const state = useUI((s) => s.appUpdate?.state ?? "");
  const bytes = useUI((s) => s.appUpdate?.bytes ?? 0);
  const total = useUI((s) => s.appUpdate?.total ?? 0);
  const error = useUI((s) => s.appUpdate?.error ?? "");
  const releaseUrl = useUI((s) => s.appUpdate?.releaseUrl ?? "");
  const [warning, setWarning] = useState<{ title: string; description: string; destructive: boolean } | null>(
    null,
  );

  useEffect(() => subscribeUpdateDialog(setOpen), []);

  useEffect(() => {
    if (!open) {
      setWarning(null);
      return;
    }
    let cancelled = false;
    void loadUpdateRiskWarning().then((next) => {
      if (!cancelled) setWarning(next);
    });
    const status = uiStore.get().appUpdate;
    if (status?.available && status.state !== "ready") {
      void StartAppUpdateDownload();
    }
    return () => {
      cancelled = true;
    };
  }, [open, version]);

  const copy = updateDialogCopy({ version, state, error, available });
  const ready = state === "ready";
  const pct = downloadPercent(bytes, total);
  const barPct = ready ? 100 : pct;
  const indeterminate = copy.showProgress && barPct == null;

  return (
    <Dialog open={open} onOpenChange={(next) => !next && closeUpdateDialog()}>
      <DialogContent showClose>
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>

        {releaseUrl ? (
          <button
            type="button"
            onClick={() => BrowserOpenURL(releaseUrl)}
            className="mt-2 text-[12.5px] text-primary hover:underline"
          >
            View changelog on GitHub
          </button>
        ) : null}

        {warning ? (
          <div className="mt-4 rounded-md bg-destructive/10 px-2.5 py-2 text-[12.5px] text-destructive">
            <p className="font-medium">{warning.title}</p>
            <p className="mt-0.5 text-destructive/90">{warning.description}</p>
          </div>
        ) : null}

        {copy.showProgress ? (
          <div className="mt-4">
            <div className="mb-1.5 flex items-center justify-between text-[12px] text-muted-foreground">
              <span>{copy.progressLabel}</span>
              <span>{barPct == null ? "…" : `${barPct}%`}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
              <div
                className={`h-full rounded-full bg-primary ${indeterminate ? "w-1/3 animate-pulse" : ""}`}
                style={indeterminate ? undefined : { width: `${barPct ?? 0}%` }}
              />
            </div>
          </div>
        ) : null}

        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="ghost" onClick={() => closeUpdateDialog()}>
            {closeUpdateLabel}
          </Button>
          <Button type="button" variant="ghost" onClick={() => void remindLaterAppUpdate()}>
            {remindLaterLabel}
          </Button>
          <Button
            type="button"
            variant={warning && ready ? "destructive" : "default"}
            disabled={copy.primaryDisabled}
            onClick={() => {
              if (state === "error") {
                void StartAppUpdateDownload();
                return;
              }
              void applyReadyAppUpdate();
            }}
          >
            {copy.primaryLabel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
