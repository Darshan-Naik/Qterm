import { ArrowRight, EyeOff, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatTime } from "@/lib/formatTime";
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
      <header className="flex shrink-0 items-center gap-2 border-b border-border/50 py-1.5 pl-3 pr-1.5">
        <span className="text-[12.5px] font-medium">Live usage</span>
        {updatedAt ? (
          <span className="text-[11px] text-muted-foreground">Updated {formatTime(updatedAt)}</span>
        ) : null}
        <Button
          size="icon"
          variant="ghost"
          className="ml-auto size-7 text-muted-foreground"
          disabled={syncing}
          aria-label="Refresh all usage"
          title="Refresh all"
          onClick={() => void refreshUsage()}
        >
          {syncing ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
        </Button>
        <Button
          size="icon"
          variant="ghost"
          className="size-7 text-muted-foreground"
          aria-label="Hide from the title bar"
          title="Hide from the title bar"
          onClick={onHide}
        >
          <EyeOff className="size-3.5" />
        </Button>
      </header>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-2">
        {reports.length === 0 ? (
          <p className="px-3 py-6 text-center text-[12px] text-muted-foreground">
            {syncing ? "Checking usage…" : "No usage recorded yet."}
          </p>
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
        className="flex shrink-0 cursor-pointer items-center justify-between border-t border-border/50 px-3 py-2 text-[12px] text-muted-foreground transition-colors hover:text-foreground"
      >
        Open full usage
        <ArrowRight className="size-3.5" />
      </button>
    </div>
  );
}
