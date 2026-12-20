import { useMemo } from "react";
import { ArrowRight, BarChart3, EyeOff, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { WithTooltip } from "@/components/ui/tooltip";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { useExclusiveMenu } from "@/hooks/useExclusiveMenu";
import { formatTime } from "@/lib/formatTime";
import { cn } from "@/lib/utils";
import { saveShowLiveUsage, uiStore, useUI } from "@/store/ui";
import { ProviderUsageCard } from "./ProviderUsageCard";
import {
  hasLimits,
  refreshLiveUsage,
  reportHeadline,
  usageBarTone,
  usageTextTone,
  useLiveUsage,
} from "./liveUsageStore";

function hideFromTitleBar() {
  void saveShowLiveUsage(false);
  toast("Live usage hidden", {
    description: "Turn it back on in Settings, Appearance.",
    action: { label: "Undo", onClick: () => void saveShowLiveUsage(true) },
  });
}

/**
 * Title-bar live usage: the focused (or fullest) agent's current limit
 * window at a glance, or its extra usage once the plan is spent; on click, every active agent's limits with a refresh
 * each and a way into the full Usage window.
 */
export function LiveUsageButton() {
  const show = useUI((s) => s.showLiveUsage);
  const focusedAdapter = useUI(
    (s) => s.sessions.find((x) => x.id === s.focusedSessionId)?.adapterId ?? ""
  );
  const { reports, updatedAt, syncing, syncingAdapterIds } = useLiveUsage();
  const [open, setOpen] = useExclusiveMenu("titlebar-live-usage");

  const visible = useMemo(() => {
    const list = reports.filter((r) => hasLimits(r) || (r.totals?.totalTokens || 0) > 0);
    return list.sort((a, b) => {
      if (a.adapterId === focusedAdapter && b.adapterId !== focusedAdapter) return -1;
      if (b.adapterId === focusedAdapter && a.adapterId !== focusedAdapter) return 1;
      const aHas = hasLimits(a);
      const bHas = hasLimits(b);
      if (aHas !== bHas) return aHas ? -1 : 1;
      if (aHas) return (reportHeadline(b)?.usedPercent ?? 0) - (reportHeadline(a)?.usedPercent ?? 0);
      return (b.totals?.totalTokens || 0) - (a.totals?.totalTokens || 0);
    });
  }, [reports, focusedAdapter]);

  const withLimits = useMemo(() => visible.filter(hasLimits), [visible]);
  // The focused agent when it has limits, otherwise the fullest one.
  const primary =
    withLimits.find((r) => r.adapterId === focusedAdapter) ??
    withLimits.reduce<(typeof withLimits)[number] | null>(
      (best, r) =>
        !best || (reportHeadline(r)?.usedPercent ?? 0) > (reportHeadline(best)?.usedPercent ?? 0)
          ? r
          : best,
      null
    );

  if (!show) return null;

  const headline = primary ? reportHeadline(primary) : null;
  const pct = headline ? Math.round(headline.usedPercent) : 0;
  const extra = Math.max(0, withLimits.length - 1);
  const primaryName = primary ? primary.name || primary.adapterId : "";
  const tip = primary && headline ? `${primaryName}: ${headline.label}, ${pct}% used` : "Live usage";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <WithTooltip label={tip} disabled={open}>
        <PopoverTrigger asChild>
          {primary && headline ? (
            <button
              type="button"
              aria-label={`${primaryName} usage, ${pct}%`}
              className={cn(
                "inline-flex h-6 shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2 text-[11px] transition-colors hover:bg-accent titlebar-no-drag",
                open && "bg-accent"
              )}
            >
              <AgentIcon agent={primary.adapterId} className="size-3.5 shrink-0 opacity-100" />
              <span className="h-1.5 w-7 overflow-hidden rounded-full bg-border/60">
                <span
                  className={cn("block h-full rounded-full transition-[width] duration-300", usageBarTone(pct))}
                  style={{ width: `${Math.max(4, Math.min(100, pct))}%` }}
                />
              </span>
              <span className={cn("font-medium tabular-nums", usageTextTone(pct, "text-foreground/85"))}>
                {pct}%
              </span>
              {extra > 0 ? (
                <span className="text-[10px] tabular-nums text-muted-foreground">+{extra}</span>
              ) : null}
            </button>
          ) : (
            <button
              type="button"
              aria-label="Live usage"
              className={cn(
                "inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground titlebar-no-drag",
                open && "bg-accent text-foreground"
              )}
            >
              {syncing ? <Loader2 className="size-3.5 animate-spin" /> : <BarChart3 className="size-3.5" />}
            </button>
          )}
        </PopoverTrigger>
      </WithTooltip>

      <PopoverContent align="end" sideOffset={6} className="w-[340px]">
        <div className="flex items-center justify-between gap-2 border-b border-border/50 px-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <span className="text-xs font-semibold text-foreground">Live usage</span>
            {syncing ? (
              <Loader2 className="size-3 shrink-0 animate-spin text-muted-foreground" />
            ) : updatedAt ? (
              <span className="truncate text-[11px] text-muted-foreground">Updated {formatTime(updatedAt)}</span>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={() => void refreshLiveUsage()}
              disabled={syncing}
              aria-label="Refresh all usage"
              title="Refresh all"
              className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-50"
            >
              <RefreshCw className={cn("size-3.5", syncing && "animate-spin")} />
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                hideFromTitleBar();
              }}
              aria-label="Hide live usage from the title bar"
              title="Hide from title bar"
              className="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            >
              <EyeOff className="size-3.5" />
            </button>
          </div>
        </div>

        <div className="max-h-[360px] space-y-2 overflow-y-auto p-2.5">
          {visible.length === 0 ? (
            <div className="rounded-md border border-dashed border-border/60 px-3 py-6 text-center text-xs text-muted-foreground">
              {syncing ? "Checking usage…" : "No usage recorded yet."}
            </div>
          ) : (
            visible.map((r) => (
              <ProviderUsageCard
                key={r.adapterId}
                report={r}
                syncing={syncingAdapterIds.includes(r.adapterId)}
                onRefresh={() => void refreshLiveUsage({ adapterId: r.adapterId })}
              />
            ))
          )}
        </div>

        <div className="border-t border-border/50 px-3 py-2">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              uiStore.set({ usageModalOpen: true });
            }}
            className="flex w-full cursor-pointer items-center justify-between text-[11.5px] text-muted-foreground transition-colors hover:text-foreground"
          >
            <span>Open full usage</span>
            <ArrowRight className="size-3.5" />
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
