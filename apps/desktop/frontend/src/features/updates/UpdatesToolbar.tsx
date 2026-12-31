import { useState } from "react";
import { Download, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { checkProviders, isRunning, updatable, useProviderUpdates } from "@/features/provider-updates";
import { runAllProviderUpdates } from "@/features/provider-updates/providerUpdateActions";
import { formatTime } from "@/lib/formatTime";
import { cn } from "@/lib/utils";
import { useAppUpdate } from "./appUpdateStore";
import { updatesSummary } from "./updateCopy";

/** The app and the agents checked together, and everything ready installed at once, the app last. */
export function UpdatesToolbar({ onCheckApp, onInstallApp }: { onCheckApp: () => Promise<void>; onInstallApp: () => Promise<void> }) {
  const app = useAppUpdate();
  const providers = useProviderUpdates().data?.providers ?? [];
  const [checking, setChecking] = useState(false);
  const [updating, setUpdating] = useState(false);
  const ready = updatable(providers).length;
  const appReady = app?.status === "ready" && app.canInstall;
  const busyChecking = checking || !!app?.checking || providers.some((p) => p.checking);
  const busyUpdating = updating || providers.some(isRunning);

  const check = async () => {
    setChecking(true);
    await Promise.all([onCheckApp(), checkProviders("", true)]);
    setChecking(false);
  };
  const updateAll = async () => {
    setUpdating(true);
    await runAllProviderUpdates();
    if (appReady) await onInstallApp();
    setUpdating(false);
  };

  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs text-muted-foreground">
        {updatesSummary(ready, !!appReady, app?.lastCheckedAt ? formatTime(app.lastCheckedAt) : "")}
      </span>
      <div className="flex items-center gap-2">
        {ready > 0 ? (
          <Button disabled={busyUpdating} onClick={() => void updateAll()}>
            {busyUpdating ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
            {busyUpdating ? "Updating…" : appReady ? "Update all and restart" : `Update all (${ready})`}
          </Button>
        ) : null}
        <Button variant="outline" disabled={busyChecking} onClick={() => void check()}>
          <RefreshCw className={cn("size-3.5", busyChecking && "animate-spin")} />
          {busyChecking ? "Checking…" : "Check for updates"}
        </Button>
      </div>
    </div>
  );
}
