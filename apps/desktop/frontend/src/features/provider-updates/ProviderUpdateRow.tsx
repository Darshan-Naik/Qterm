import { Copy, Download, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { runAgentInstaller } from "@/features/agent-installs";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { formatTime } from "@/lib/formatTime";
import { cn } from "@/lib/utils";
import { ProviderChannelPicker } from "./ProviderChannelPicker";
import { ProviderRunNote } from "./ProviderRunNote";
import { ProviderStatusChip } from "./ProviderStatusChip";
import {
  formatVersion,
  isBehind,
  isRunning,
  methodLabel,
} from "./providerUpdateModel";
import { checkProviders, runProviderUpdate } from "./providerUpdateActions";
import type { ProviderUpdate } from "./types";

function copy(command: string) {
  void navigator.clipboard.writeText(command).then(
    () => toast.success("Command copied"),
    () => toast.error("Couldn't copy the command"),
  );
}

/** One agent CLI: its version, how it was installed, and its update. */
export function ProviderUpdateRow({
  provider: p,
}: {
  provider: ProviderUpdate;
}) {
  const behind = isBehind(p);
  const running = isRunning(p);
  const manualBehind = p.installed && behind && !p.canAutoUpdate;

  return (
    <div className={cn("px-4 py-3.5", !p.enabled && "opacity-60")}>
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <div className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-muted/60">
            <AgentIcon agent={p.adapterId} className="size-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[13px] font-medium">{p.displayName}</span>
              {p.currentVersion ? (
                <code className="rounded bg-muted/60 px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground">
                  {formatVersion(p.currentVersion)}
                </code>
              ) : null}
              {behind && p.latestVersion ? (
                <>
                  <span className="text-[11px] text-muted-foreground">to</span>
                  <code className="rounded bg-primary/12 px-1.5 py-0.5 font-mono text-[10.5px] text-primary">
                    {formatVersion(p.latestVersion)}
                  </code>
                </>
              ) : null}
              <ProviderStatusChip provider={p} />
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
              {p.installed ? (
                <span
                  title={p.realPath}
                  className="rounded border border-border/60 px-1.5 py-px text-[10px]"
                >
                  {methodLabel(p.installMethod)}
                </span>
              ) : null}
              {p.status === "required-update" && p.minVersion ? (
                <span className="text-amber-600 dark:text-amber-400">
                  Needs {formatVersion(p.minVersion)} or newer
                </span>
              ) : null}
              {p.channelSwitch ? <span>Moves to the Latest package</span> : null}
              {manualBehind ? <span>Updated outside Qterm</span> : null}
              {p.installed && p.checkedAt && !behind ? (
                <span>Checked {formatTime(p.checkedAt)}</span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {!p.installed && p.installCommand ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1.5 text-[11.5px]"
              title={p.installCommand}
              onClick={() => void runAgentInstaller(p.adapterId)}
            >
              <Download className="size-3" />
              Install
            </Button>
          ) : null}
          {p.installed && behind && p.canAutoUpdate ? (
            <Button
              size="sm"
              variant={p.status === "required-update" ? "default" : "outline"}
              className="h-7 gap-1.5 text-[11.5px]"
              disabled={running}
              title={p.updateCommand}
              onClick={() => void runProviderUpdate(p.adapterId)}
            >
              {running ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <Download className="size-3" />
              )}
              {p.run.status === "queued"
                ? "Queued"
                : running
                  ? "Updating…"
                  : "Update"}
            </Button>
          ) : null}
          {manualBehind && p.updateCommand ? (
            <Button
              size="sm"
              variant="outline"
              className="h-7 gap-1.5 text-[11.5px]"
              title={p.updateCommand}
              onClick={() => copy(p.updateCommand!)}
            >
              <Copy className="size-3" />
              Copy command
            </Button>
          ) : null}
          <Button
            size="icon"
            variant="ghost"
            className="size-7 text-muted-foreground"
            disabled={p.checking || running}
            title={`Check ${p.displayName}`}
            aria-label={`Check ${p.displayName} for updates`}
            onClick={() => void checkProviders(p.adapterId)}
          >
            <RefreshCw
              className={cn("size-3.5", p.checking && "animate-spin")}
            />
          </Button>
        </div>
      </div>

      <div className="pl-9">
        <ProviderRunNote run={p.run} />
        {p.releaseChannel ? (
          <div className="mt-2.5">
            <ProviderChannelPicker adapterId={p.adapterId} label="Channel" />
          </div>
        ) : null}
      </div>
    </div>
  );
}
