import { ArrowRight, EyeOff, RefreshCw } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { formatTime } from "@/lib/formatTime";
import { cn } from "@/lib/utils";
import { LiveUsageCard } from "./LiveUsageCard";
import { refreshUsage } from "./liveUsage";
import type { AgentUsageReport } from "./types";

type LiveUsagePanelProps = {
  reports: AgentUsageReport[];
  updatedAt?: number;
  syncingIds: readonly string[];
  onHide: () => void;
  onOpenDetails: () => void;
};

/** What the title bar's usage opens onto: every agent's limits. */
export function LiveUsagePanel({ reports, updatedAt, syncingIds, onHide, onOpenDetails }: LiveUsagePanelProps) {
  const syncing = syncingIds.length > 0;
  return (
    <div className="flex max-h-[inherit] flex-col">
      <header className="flex shrink-0 items-center gap-2 border-b border-border/60 py-1.5 pl-3 pr-1.5">
        <span className="text-sm font-medium">Live usage</span>
        {updatedAt ? (
          <span className="text-meta text-muted-foreground">Updated {formatTime(updatedAt)}</span>
        ) : null}
        <IconButton label="Refresh all" className="ml-auto" disabled={syncing} onClick={() => void refreshUsage()}>
          <RefreshCw className={cn(syncing && "animate-spin")} />
        </IconButton>
        <IconButton label="Hide from the bar" onClick={onHide}>
          <EyeOff />
        </IconButton>
      </header>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
        {reports.length === 0 ? (
          <EmptyState look="inline" title={syncing ? "Checking usage…" : "No usage recorded yet"} />
        ) : (
          reports.map((r) => (
            <LiveUsageCard
              key={r.adapterId}
              report={r}
              syncing={syncingIds.includes(r.adapterId)}
              onRefresh={() => void refreshUsage({ adapterId: r.adapterId })}
            />
          ))
        )}
      </div>
      <button
        type="button"
        onClick={onOpenDetails}
        className="flex shrink-0 cursor-pointer items-center justify-between border-t border-border/60 px-3 py-2 text-xs text-muted-foreground transition-colors hover:text-foreground focus-ring-inset"
      >
        Open full usage
        <ArrowRight className="size-3.5" />
      </button>
    </div>
  );
}
