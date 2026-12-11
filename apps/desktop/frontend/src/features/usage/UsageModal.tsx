import { useEffect, useState } from "react";
import { BarChart3, Loader2, RefreshCw } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { uiStore, useUI } from "@/store/ui";
import { ListAgentUsage } from "../../../wailsjs/go/main/App";
import { LimitGauges } from "./LimitGauges";
import type { AgentUsageReport } from "./types";

function formatTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

export function UsageModal() {
  const open = useUI((s) => s.usageModalOpen);
  const [reports, setReports] = useState<AgentUsageReport[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    void ListAgentUsage()
      .then((raw) => {
        if (cancelled) return;
        const list = (Array.isArray(raw) ? raw : []) as AgentUsageReport[];
        setReports(list);
        const withData = list.filter((r) => (r.totals?.totalTokens || 0) > 0 || r.limits);
        setViewing(withData[0]?.adapterId ?? list[0]?.adapterId ?? null);
      })
      .catch((e) => {
        if (!cancelled) setError(String((e as { message?: string })?.message || e || "Failed"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const active =
    reports.find((r) => r.adapterId === viewing) ?? reports[0] ?? null;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => uiStore.set({ usageModalOpen: next })}
    >
      <DialogContent className="max-w-2xl gap-0 p-0">
        <DialogHeader className="border-b border-border/50 px-6 py-4">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-muted-foreground" />
            <DialogTitle>Usage</DialogTitle>
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" /> : null}
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="ml-auto size-7"
              disabled={loading}
              onClick={() => uiStore.set({ usageModalOpen: false })}
              aria-label="Close"
            >
              <span className="sr-only">Close</span>
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-7"
              disabled={loading}
              title="Refresh"
              onClick={() => {
                setLoading(true);
                void ListAgentUsage()
                  .then((raw) => setReports((Array.isArray(raw) ? raw : []) as AgentUsageReport[]))
                  .catch((e) => setError(String((e as { message?: string })?.message || e)))
                  .finally(() => setLoading(false));
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          </div>
          <DialogDescription className="mt-1">
            Token usage and live limits per agent.
          </DialogDescription>
        </DialogHeader>

        <div className="max-h-[60vh] min-h-[320px] overflow-y-auto px-6 py-5">
          {error ? (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-3 text-xs text-destructive">
              Failed to read usage: {error}
            </div>
          ) : null}

          {reports.length > 1 ? (
            <div
              role="tablist"
              aria-label="Agent"
              className="mb-4 flex items-center gap-1 rounded-md border border-border/60 bg-background/60 p-0.5"
            >
              {reports.map((r) => {
                const on = r.adapterId === active?.adapterId;
                return (
                  <button
                    key={r.adapterId}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    className={cn(
                      "rounded px-2.5 py-1 text-[12px] font-medium transition-colors",
                      on ? "bg-secondary text-foreground" : "text-muted-foreground hover:text-foreground",
                    )}
                    onClick={() => setViewing(r.adapterId)}
                  >
                    {r.name || r.adapterId}
                  </button>
                );
              })}
            </div>
          ) : null}

          {!loading && !active ? (
            <p className="text-[13px] text-muted-foreground">
              No agent usage yet. Connect an agent under Settings, then come back.
            </p>
          ) : null}

          {active ? (
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Stat label="Tokens" value={formatTokens(active.totals?.totalTokens || 0)} />
                <Stat label="Sessions" value={String(active.totals?.sessions || 0)} />
                <Stat label="Input" value={formatTokens(active.totals?.inputTokens || 0)} />
                <Stat label="Output" value={formatTokens(active.totals?.outputTokens || 0)} />
              </div>

              {active.limits ? <LimitGauges limits={active.limits} /> : null}

              {active.byModel?.length ? (
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-foreground/90">By model</span>
                  <ul className="space-y-1.5">
                    {active.byModel.map((m) => (
                      <li
                        key={m.model}
                        className="flex items-center justify-between gap-2 text-[12.5px]"
                      >
                        <span className="truncate text-foreground/90">{m.model}</span>
                        <span className="shrink-0 tabular-nums text-muted-foreground">
                          {formatTokens(m.totalTokens)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border/50 bg-secondary/30 px-3 py-2">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="mt-0.5 text-[15px] font-medium tabular-nums">{value}</div>
    </div>
  );
}
