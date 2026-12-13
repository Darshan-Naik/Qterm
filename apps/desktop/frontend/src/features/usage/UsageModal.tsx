import { useCallback, useEffect, useMemo, useState } from "react";
import { BarChart3, Loader2, RefreshCw } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { cn } from "@/lib/utils";
import { refreshAgentUsage, useAgentUsage } from "@/queries";
import { uiStore, useUI } from "@/store/ui";
import { DefaultAdapterID } from "../../../wailsjs/go/main/App";
import { AgentUsageCard } from "./AgentUsageCard";
import type { AgentUsageReport } from "./types";

export function UsageModal() {
  const open = useUI((s) => s.usageModalOpen);
  const usageQuery = useAgentUsage(open);
  const [defaultAdapterId, setDefaultAdapterId] = useState<string>("");
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);

  const reports = useMemo(
    () =>
      ((Array.isArray(usageQuery.data) ? usageQuery.data : []) as AgentUsageReport[]).filter(
        (r) => r.adapterId && r.adapterId !== "plain",
      ),
    [usageQuery.data],
  );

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

  // Pick a sensible initial tab when reports arrive and none is selected yet.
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

  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    setRefreshError(null);
    void refreshAgentUsage()
      .catch((e) => {
        setRefreshError(String((e as { message?: string })?.message || e || "Failed"));
      })
      .finally(() => {
        setRefreshing(false);
      });
  }, []);

  const loading = refreshing || usageQuery.isFetching;
  const error =
    refreshError ??
    (usageQuery.isError
      ? String((usageQuery.error as { message?: string })?.message || usageQuery.error || "Failed")
      : null);
  const fetchedAt = usageQuery.updatedAt ?? null;
  const active = shown.find((r) => r.adapterId === viewing) ?? shown[0] ?? null;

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
            {loading ? <Loader2 className="size-3.5 animate-spin text-muted-foreground" /> : null}
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="ml-auto size-7"
              disabled={loading}
              title="Refresh"
              aria-label="Refresh usage"
              onClick={handleRefresh}
            >
              <RefreshCw className={cn("size-3.5", loading && "animate-spin")} />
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
              <div
                role="tablist"
                aria-label="Agent"
                className="flex items-center gap-1 overflow-x-auto rounded-md border border-border/60 bg-background/60 p-0.5"
              >
                {shown.map((r) => {
                  const isActive = r.adapterId === active?.adapterId;
                  const isDefault = r.adapterId === defaultAdapterId;
                  return (
                    <button
                      key={r.adapterId}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setViewing(r.adapterId)}
                      className={cn(
                        "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded px-2.5 text-xs font-medium transition-colors",
                        isActive
                          ? "bg-accent text-accent-foreground"
                          : "text-muted-foreground hover:bg-accent/40 hover:text-foreground",
                      )}
                    >
                      <AgentIcon agent={r.adapterId} className="size-3.5 shrink-0" />
                      <span>{r.name || r.adapterId}</span>
                      {isDefault ? (
                        <span className="text-[9px] uppercase tracking-wider text-muted-foreground/80">
                          default
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            ) : null}

            {loading && !active ? (
              <div className="flex items-center justify-center gap-2 py-16 text-[13px] text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                Loading usage…
              </div>
            ) : !loading && !error && withData.length === 0 ? (
              <div className="rounded-md border border-dashed border-border/60 px-3 py-10 text-center text-sm text-muted-foreground">
                No usage recorded yet. Run an agent session and it will show up here.
              </div>
            ) : null}

            {active && withData.length > 0 ? (
              <AgentUsageCard
                report={active}
                fetchedAt={fetchedAt}
                refreshing={loading}
                onRefresh={handleRefresh}
              />
            ) : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
