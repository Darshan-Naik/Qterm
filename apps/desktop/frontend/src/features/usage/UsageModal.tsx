import { useEffect, useMemo, useRef, useState } from "react";
import { BarChart3, Eye, EyeOff, Loader2, RefreshCw } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ProviderPicker } from "@/features/provider-picker";
import { cn } from "@/lib/utils";
import { saveShowLiveUsage, uiStore, useUI } from "@/store/ui";
import { SyncAgentUsage, DefaultAdapterID } from "../../../wailsjs/go/main/App";
import { AgentUsageCard } from "./AgentUsageCard";
import { refreshLiveUsage, reportHeadline, usageTextTone, useLiveUsage } from "./liveUsageStore";

/** Older than this when the window opens, limits are read again behind it. */
const STALE_MS = 2 * 60_000;

function errorText(e: unknown): string {
  return String((e as { message?: string })?.message || e || "Failed");
}

export function UsageModal() {
  const open = useUI((s) => s.usageModalOpen);
  const showLiveUsage = useUI((s) => s.showLiveUsage);
  const { reports, updatedAt, syncing, syncingAdapterIds } = useLiveUsage();
  const [defaultAdapterId, setDefaultAdapterId] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);

  // Opening shows the last reading at once; a stale one gets a limits read
  // behind it, never clearing what is on screen.
  const latest = useRef({ updatedAt, count: reports.length });
  latest.current = { updatedAt, count: reports.length };
  useEffect(() => {
    if (!open) return;
    setError(null);
    const { updatedAt: at, count } = latest.current;
    if (count > 0 && at > 0 && Date.now() - at <= STALE_MS) return;
    let alive = true;
    void SyncAgentUsage({ limitsOnly: count > 0 ? true : undefined }).catch((e) => {
      if (alive) setError(errorText(e));
    });
    return () => {
      alive = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    void DefaultAdapterID()
      .then((defId) => {
        if (alive) setDefaultAdapterId(String(defId || ""));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [open]);

  const withData = useMemo(
    () => reports.filter((r) => (r.totals?.totalTokens || 0) > 0 || r.limits !== null),
    [reports],
  );
  const shown = withData.length > 0 ? withData : reports;
  const pickerOptions = useMemo(
    () => shown.map((r) => ({ id: r.adapterId, name: r.name || r.adapterId })),
    [shown],
  );
  const headlinePercent = useMemo(() => {
    const out = new Map<string, number>();
    for (const r of shown) {
      const headline = reportHeadline(r);
      if (headline) out.set(r.adapterId, Math.round(headline.usedPercent));
    }
    return out;
  }, [shown]);

  // Pick a sensible initial agent when reports arrive and none is selected yet.
  useEffect(() => {
    if (!open || shown.length === 0) return;
    if (viewing && shown.some((r) => r.adapterId === viewing)) return;
    const preferred =
      withData.find((r) => r.adapterId === defaultAdapterId) ??
      withData[0] ??
      reports.find((r) => r.adapterId === defaultAdapterId) ??
      reports[0] ??
      null;
    setViewing(preferred?.adapterId ?? null);
  }, [open, shown, withData, reports, defaultAdapterId, viewing]);

  const refresh = (adapterId?: string) => {
    setError(null);
    void refreshLiveUsage(adapterId ? { adapterId } : {}).catch((e) => setError(errorText(e)));
  };

  const active = shown.find((r) => r.adapterId === viewing) ?? shown[0] ?? null;
  const activeSyncing = syncing && (!active || syncingAdapterIds.includes(active.adapterId));

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => uiStore.set({ usageModalOpen: next })}
    >
      <DialogContent size="xl" className="gap-0 p-0" showClose>
        <DialogHeader className="border-b border-border/50 px-6 py-4">
          <div className="flex items-center gap-2 pr-8">
            <BarChart3 className="size-4 text-muted-foreground" />
            <DialogTitle>Usage</DialogTitle>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-accent/60 px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground">
              <span
                aria-hidden
                className={cn("size-1.5 rounded-full bg-status-running", syncing && "animate-pulse")}
              />
              Live
            </span>
            {syncing ? <Loader2 className="size-3.5 animate-spin text-muted-foreground" /> : null}
            <button
              type="button"
              onClick={() => void saveShowLiveUsage(!showLiveUsage)}
              className="ml-auto inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-md border border-border/60 px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              {showLiveUsage ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
              {showLiveUsage ? "Hide from title bar" : "Show in title bar"}
            </button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-7"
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

        <div className="max-h-[65vh] min-h-[420px] overflow-y-auto px-6 py-5">
          <div className="space-y-4">
            {error ? (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-3 text-xs text-destructive">
                Failed to read usage: {error}
              </div>
            ) : null}

            {shown.length > 1 ? (
              <ProviderPicker
                providers={pickerOptions}
                value={active?.adapterId}
                onChange={setViewing}
                defaultProviderId={defaultAdapterId}
                showManageLink={false}
                size="sm"
                renderExtra={(p) => {
                  const pct = headlinePercent.get(p.id);
                  return pct === undefined ? null : (
                    <span className={cn("text-[11px] tabular-nums", usageTextTone(pct))}>{pct}%</span>
                  );
                }}
              />
            ) : null}

            {syncing && !active ? (
              <div className="flex items-center justify-center gap-2 py-16 text-[13px] text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                Loading usage…
              </div>
            ) : !syncing && !error && withData.length === 0 ? (
              <div className="rounded-md border border-dashed border-border/60 px-3 py-10 text-center text-sm text-muted-foreground">
                No usage recorded yet. Run an agent session and it will show up here.
              </div>
            ) : null}

            {active && withData.length > 0 ? (
              <AgentUsageCard
                report={active}
                fetchedAt={active.fetchedAt ?? (updatedAt || null)}
                refreshing={activeSyncing}
                onRefresh={() => refresh(active.adapterId)}
              />
            ) : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
