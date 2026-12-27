import { ArrowUpCircle, Download, ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatBytes } from "@/lib/formatBytes";
import { formatTime } from "@/lib/formatTime";
import { cn } from "@/lib/utils";
import { BrowserOpenURL } from "../../../wailsjs/runtime/runtime";
import type { AppUpdate } from "./appUpdateStore";
import { UpdateBadgeChip } from "./UpdateBadgeChip";
import { UpdateNotes } from "./UpdateNotes";
import { downloadPercent, updateBadge } from "./updateCopy";

type AppUpdateCardProps = {
  update: AppUpdate | null;
  /** Why the check just asked for couldn't be made. */
  checkError: string;
  installing: boolean;
  onCheck: () => void;
  onDownload: () => void;
  onInstall: () => void;
};

const ACTION = "h-7 gap-1.5 text-[11.5px] [&_svg]:size-3.5";

/** Settings › Updates: the app's version, its update, and the one thing to do about it. */
export function AppUpdateCard({ update, checkError, installing, onCheck, onDownload, onInstall }: AppUpdateCardProps) {
  const status = update?.status ?? "idle";
  const problem = checkError || (status === "error" ? update?.message || "The update failed." : "");
  const restarting = installing || status === "installing";
  const pending = status === "available" || status === "downloading" || status === "ready" || status === "installing";
  const percent = downloadPercent(update?.bytes ?? 0, update?.total ?? 0);

  const hint = problem
    ? problem
    : update && !update.canInstall && pending
      ? "Development build. Run the packaged app to install updates."
      : status === "ready"
        ? "Downloaded. Restarting installs and reopens the app."
        : update?.lastCheckedAt
          ? `Last checked ${formatTime(update.lastCheckedAt)}`
          : "Not checked yet.";

  return (
    <div className="px-4 py-3.5">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[13px] font-medium">Qterm</span>
            {update?.currentVersion ? (
              <code className="rounded bg-muted/60 px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground">
                v{update.currentVersion}
              </code>
            ) : null}
            {pending && update?.latestVersion ? (
              <>
                <span className="text-[11px] text-muted-foreground">→</span>
                <code className="rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-primary">
                  v{update.latestVersion}
                </code>
              </>
            ) : null}
            <UpdateBadgeChip badge={updateBadge(update, { installing, failed: problem !== "" })} />
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-muted-foreground">
            <span className={problem ? "text-destructive" : undefined}>{hint}</span>
            {update?.releaseUrl ? (
              <button
                type="button"
                onClick={() => BrowserOpenURL(update.releaseUrl)}
                className="inline-flex items-center gap-1 text-foreground/75 underline-offset-2 hover:text-foreground hover:underline"
              >
                Release
                <ExternalLink className="size-3" />
              </button>
            ) : null}
          </div>
        </div>

        {status === "ready" || restarting ? (
          <Button size="sm" className={ACTION} disabled={restarting || !update?.canInstall} onClick={onInstall}>
            {restarting ? <Loader2 className="animate-spin" /> : <ArrowUpCircle />}
            {restarting ? "Restarting…" : "Restart to update"}
          </Button>
        ) : (status === "available" || (status === "error" && update?.errorPhase === "download")) && update?.canInstall ? (
          <Button size="sm" variant="outline" className={ACTION} onClick={onDownload}>
            <Download />
            {status === "error" ? "Try again" : "Download"}
          </Button>
        ) : (
          <Button
            size="sm"
            variant="outline"
            className={ACTION}
            disabled={update?.checking || status === "downloading"}
            onClick={onCheck}
          >
            <RefreshCw className={cn(update?.checking && "animate-spin")} />
            {problem ? "Retry" : "Check"}
          </Button>
        )}
      </div>

      {status === "downloading" ? (
        <div className="mt-3 flex items-center gap-2.5">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
            <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${percent}%` }} />
          </div>
          <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-muted-foreground">
            {percent}%{update?.total ? ` · ${formatBytes(update.bytes)} / ${formatBytes(update.total)}` : ""}
          </span>
        </div>
      ) : null}

      {pending && update?.latestVersion ? <UpdateNotes version={update.latestVersion} /> : null}
    </div>
  );
}
