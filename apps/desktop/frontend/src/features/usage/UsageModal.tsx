import { useEffect, useMemo, useRef, useState } from "react";
import { BarChart3, Loader2, RefreshCw } from "lucide-react";
import { ProviderPicker } from "@/components/agent/ProviderPicker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useInstalledAdapters } from "@/hooks/useInstalledAdapters";
import { errorMessage } from "@/lib/errorMessage";
import { cn } from "@/lib/utils";
import { uiStore, useUI } from "@/store/ui";
import { AgentUsageCard } from "./AgentUsageCard";
import { hasLimits, hasUsage, reportPercent, usageTone } from "./headline";
import { refreshUsage, useLiveUsage } from "./liveUsage";
import { setLiveUsageShown } from "./liveUsagePref";
import { USAGE_TEXT } from "./UsageWindowRow";

/** Older than this when the dialog opens, usage is read again behind it. */
const STALE_MS = 2 * 60_000;

/** Token use, estimated spend and plan limits, one agent at a time. */
export function UsageModal() {
  const open = useUI((s) => s.usageModalOpen);
  const showLiveUsage = useUI((s) => s.showLiveUsage);
  const { reports: all, updatedAt = 0, syncing, syncingAdapterIds } = useLiveUsage();
  const { adapters, defaultAdapterId } = useInstalledAdapters(open);
  const [picked, setPicked] = useState("");
  const [error, setError] = useState<string | null>(null);

  // An agent never used is offered only when none has been.
  const reports = useMemo(() => (all.some(hasUsage) ? all.filter(hasUsage) : all), [all]);
  const offered = useMemo(
    () => adapters.filter((a) => reports.some((r) => r.adapterId === a.id)),
    [adapters, reports]
  );
  // The pick while it has a report, else the default agent, else the one used most.
  const report =
    reports.find((r) => r.adapterId === picked) ??
    reports.find((r) => r.adapterId === defaultAdapterId) ??
    reports[0];

  const refresh = (options?: Parameters<typeof refreshUsage>[0]) => {
    setError(null);
    void refreshUsage(options).catch((e) => setError(errorMessage(e, "Couldn't read usage")));
  };

  // It opens on the last reading, whatever its age.
  const readAt = useRef(updatedAt);
  readAt.current = updatedAt;
  useEffect(() => {
    if (open && Date.now() - readAt.current > STALE_MS) refresh({ fresh: false });
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={(next) => uiStore.set({ usageModalOpen: next })}>
      <DialogContent size="xl" className="gap-0 p-0" showClose>
        <DialogHeader className="border-b border-border/50 px-6 py-4">
          <div className="flex items-center gap-2 pr-8">
            <BarChart3 className="size-4 text-muted-foreground" />
            <DialogTitle>Usage</DialogTitle>
            {offered.length > 0 && report ? (
              <ProviderPicker
                className="ml-2 w-52"
                providers={offered}
                value={report.adapterId}
                defaultId={defaultAdapterId}
                onChange={setPicked}
                renderExtra={(p) => {
                  const r = reports.find((x) => x.adapterId === p.id);
                  if (!r || !hasLimits(r)) return null;
                  const percent = reportPercent(r);
                  return (
                    <span className={cn("text-[11px] tabular-nums", USAGE_TEXT[usageTone(percent)])}>
                      {percent}%
                    </span>
                  );
                }}
              />
            ) : null}
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="ml-auto size-7"
              disabled={syncing}
              title="Refresh all"
              aria-label="Refresh all usage"
              onClick={() => refresh()}
            >
              <RefreshCw className={cn("size-3.5", syncing && "animate-spin")} />
            </Button>
          </div>
          <DialogDescription className="mt-1">
            Token usage, estimated spend, and live limits per agent.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[65vh] min-h-[420px] space-y-4 overflow-y-auto px-6 py-5">
          {error ? (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-3 text-xs text-destructive">
              {error}
            </div>
          ) : null}
          {report && hasUsage(report) ? (
            <AgentUsageCard
              report={report}
              fetchedAt={report.fetchedAt ?? null}
              refreshing={syncingAdapterIds.includes(report.adapterId)}
              onRefresh={() => refresh({ adapterId: report.adapterId })}
            />
          ) : syncing ? (
            <div className="flex items-center justify-center gap-2 py-16 text-[13px] text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Loading usage…
            </div>
          ) : (
            <div className="rounded-md border border-dashed border-border/60 px-3 py-10 text-center text-sm text-muted-foreground">
              No usage recorded yet. Run an agent session and it will show up here.
            </div>
          )}
        </div>

        <label className="flex items-center justify-between gap-4 border-t border-border/50 px-6 py-3 text-[12.5px]">
          <span className="text-muted-foreground">Show live usage in the title bar</span>
          <Switch
            checked={showLiveUsage}
            onCheckedChange={(on) => void setLiveUsageShown(on)}
            aria-label="Show live usage in the title bar"
          />
        </label>
      </DialogContent>
    </Dialog>
  );
}
