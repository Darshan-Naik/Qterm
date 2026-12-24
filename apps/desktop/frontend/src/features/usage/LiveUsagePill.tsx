import { useMemo, useState } from "react";
import { BarChart3 } from "lucide-react";
import { useBarPlacement } from "@/components/bar-item";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { useInstalledAdapters } from "@/hooks/useInstalledAdapters";
import { cn } from "@/lib/utils";
import { uiStore, useUI } from "@/store/ui";
import { hasLimits, headlineWindow, orderReports, primaryReport, usageTone } from "./headline";
import { useLiveUsage } from "./liveUsage";
import { hideLiveUsage } from "./liveUsagePref";
import { LiveUsagePanel } from "./LiveUsagePanel";
import { UsageBar } from "./UsageBar";
import { USAGE_TEXT } from "./UsageWindowRow";

/** The agent of the session in front, "" for a plain terminal. */
function useCurrentAgent(): string {
  return useUI((s) => {
    const session = s.sessions.find((x) => x.id === s.focusedSessionId);
    return session?.adapterId || session?.agentCli || "";
  });
}

/**
 * How much of a plan is left, at a glance: the agent in front, or the fullest
 * plan when it has none. Opens onto every agent's limits. Whether it is in a
 * bar at all is the bar's to say.
 */
export function LiveUsagePill() {
  const [open, setOpen] = useState(false);
  const { side, align } = useBarPlacement();
  const { reports, updatedAt, syncingIds } = useLiveUsage();
  const { defaultAdapterId } = useInstalledAdapters();
  const inFront = useCurrentAgent();
  const currentId = inFront && inFront !== "plain" ? inFront : defaultAdapterId;
  const ordered = useMemo(() => orderReports(reports, currentId), [reports, currentId]);
  const primary = useMemo(() => primaryReport(reports, currentId), [reports, currentId]);
  const headline = headlineWindow(primary?.limits?.windows);
  const percent = Math.round(headline?.usedPercent ?? 0);
  const others = ordered.filter(hasLimits).length - 1;
  const label = primary && headline ? `${primary.name}: ${headline.label}, ${percent}% used` : "Usage";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={label}
        title={label}
        className={cn(
          "titlebar-no-drag inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md text-[11.5px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 data-[state=open]:bg-accent",
          primary ? "px-2" : "w-7 justify-center"
        )}
      >
        {primary ? (
          <>
            <AgentIcon agent={primary.adapterId} className="size-3.5" />
            <UsageBar percent={percent} className="w-7" />
            <span className={cn("tabular-nums", USAGE_TEXT[usageTone(percent)])}>{percent}%</span>
            {others > 0 ? <span className="text-[10.5px] tabular-nums opacity-70">+{others}</span> : null}
          </>
        ) : (
          <BarChart3 className="size-4" />
        )}
      </PopoverTrigger>
      <PopoverContent side={side} align={align} className="w-80">
        <LiveUsagePanel
          reports={ordered}
          updatedAt={updatedAt}
          syncingIds={syncingIds}
          onHide={() => {
            setOpen(false);
            hideLiveUsage();
          }}
          onOpenDetails={() => {
            setOpen(false);
            uiStore.set({ usageModalOpen: true });
          }}
        />
      </PopoverContent>
    </Popover>
  );
}
