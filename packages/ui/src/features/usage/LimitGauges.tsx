import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { RelativeTime } from "@/components/ui/relative-time";
import { cn } from "@/lib/utils";
import type { UsageLimits } from "./types";
import { UsageWindowRow } from "./UsageWindowRow";

type LimitGaugesProps = {
  limits: UsageLimits;
  refreshing: boolean;
  onRefresh: () => void;
  /** Under a title of its own already: only when they were read, and a button to read them again. */
  inline?: boolean;
  /** Unix ms of when they were read, said while inline. */
  fetchedAt?: number;
};

const ago = (at: number, now: number): string => {
  const minutes = Math.floor((now - at) / 60_000);
  if (minutes < 1) return "Updated just now";
  if (minutes < 60) return `Updated ${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `Updated ${hours}h ago` : `Updated ${Math.floor(hours / 24)}d ago`;
};

/** A plan's limit windows. Where they were read is said only when it wasn't live. */
export function LimitGauges({ limits, refreshing, onRefresh, inline, fetchedAt }: LimitGaugesProps) {
  if (!limits.windows.length && !limits.note) return null;
  const from = limits.source.trim();
  const source = from && from.toLowerCase() !== "live" ? from : null;
  const icon = <RefreshCw className={cn(refreshing && "animate-spin")} />;
  return (
    <div className="space-y-2.5">
      {inline ? null : (
        <div className="flex items-center justify-between gap-2">
          <span className="text-meta font-medium uppercase tracking-wider text-muted-foreground">
            Usage limits
            {source ? <span className="font-normal normal-case tracking-normal"> · {source}</span> : null}
          </span>
          <Button size="sm" variant="ghost" disabled={refreshing} onClick={onRefresh} title="Refresh usage limits">
            {icon}
            Refresh
          </Button>
        </div>
      )}
      {limits.note ? <p className="text-xs leading-relaxed text-muted-foreground">{limits.note}</p> : null}
      {limits.windows.map((w) => (
        <UsageWindowRow key={w.label} window={w} />
      ))}
      {inline ? (
        <div className="flex h-6 items-center justify-between gap-2 text-meta text-muted-foreground">
          <span className="min-w-0 truncate">
            {refreshing ? "Reading…" : fetchedAt ? <RelativeTime at={fetchedAt} format={ago} /> : null}
            {source ? ` · ${source}` : null}
          </span>
          <IconButton label="Refresh usage limits" className="-mr-1" disabled={refreshing} onClick={onRefresh}>
            {icon}
          </IconButton>
        </div>
      ) : null}
    </div>
  );
}
