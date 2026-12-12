import { useState } from "react";
import { ArrowUpCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { applyReadyAppUpdate, loadUpdateRiskWarning, openUpdateDialog } from "./checkAppUpdate";
import { downloadPercent } from "./updateInstallWarning";

/**
 * Top-bar update button: download progress while a new version comes in,
 * then one click to restart into it. Running work sends the click to the
 * update dialog, which says what a restart would kill.
 */
export function UpdateButton() {
  const available = useUI((s) => s.appUpdate?.available ?? false);
  const skipped = useUI((s) => s.appUpdate?.skipped ?? false);
  const state = useUI((s) => s.appUpdate?.state ?? "");
  const version = useUI((s) => s.appUpdate?.latestVersion ?? "");
  const pct = useUI((s) => downloadPercent(s.appUpdate?.bytes ?? 0, s.appUpdate?.total ?? 0));
  // Local: a successful install never replies (the app quits).
  const [installing, setInstalling] = useState(false);

  const ready = state === "ready";
  const downloading = state === "downloading";
  if (!installing && (!available || skipped || !(ready || downloading))) return null;

  const restarting = installing && ready;
  const label = restarting ? "Restarting…" : ready ? "Update" : `Downloading ${pct ?? 0}%`;
  const tooltip = ready
    ? `Qterm ${version} is ready. Restart to install.`
    : `Downloading Qterm ${version}`;

  const onClick = async () => {
    if (!ready) {
      openUpdateDialog();
      return;
    }
    if (await loadUpdateRiskWarning()) {
      openUpdateDialog();
      return;
    }
    setInstalling(true);
    if (!(await applyReadyAppUpdate())) setInstalling(false);
  };

  return (
    <WithTooltip label={tooltip}>
      <Button
        type="button"
        size="sm"
        variant={ready ? "default" : "ghost"}
        disabled={restarting}
        onClick={() => void onClick()}
        className={cn(
          "h-6 shrink-0 gap-1 px-2 text-[11px] tabular-nums titlebar-no-drag [&_svg]:size-3",
          !ready && "text-muted-foreground"
        )}
      >
        {restarting || downloading ? (
          <Loader2 className="animate-spin" />
        ) : (
          <ArrowUpCircle />
        )}
        {label}
      </Button>
    </WithTooltip>
  );
}
