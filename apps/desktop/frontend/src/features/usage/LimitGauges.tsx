import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { UsageLimits } from "./types";
import { UsageWindowRow } from "./UsageWindowRow";

type LimitGaugesProps = {
  limits: UsageLimits;
  refreshing: boolean;
  onRefresh: () => void;
};

/** A plan's limit windows. Where they were read is said only when it wasn't live. */
export function LimitGauges({ limits, refreshing, onRefresh }: LimitGaugesProps) {
  if (!limits.windows.length && !limits.note) return null;
  const source = limits.source.trim();
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-meta font-medium uppercase tracking-wider text-muted-foreground">
          Usage limits
          {source && source.toLowerCase() !== "live" ? (
            <span className="font-normal normal-case tracking-normal"> · {source}</span>
          ) : null}
        </span>
        <Button size="sm" variant="ghost" disabled={refreshing} onClick={onRefresh} title="Refresh usage limits">
          <RefreshCw className={cn(refreshing && "animate-spin")} />
          Refresh
        </Button>
      </div>
      {limits.note ? <p className="text-xs leading-relaxed text-muted-foreground">{limits.note}</p> : null}
      {limits.windows.map((w) => (
        <UsageWindowRow key={w.label} window={w} />
      ))}
    </div>
  );
}
