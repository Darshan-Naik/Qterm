import { useMemo, useState } from "react";
import { BarChart3 } from "lucide-react";
import { useBarPlacement } from "@/components/bar-item";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { cn } from "@/lib/utils";
import { workingSession } from "@/lib/workingSession";
import { uiStore, useUI } from "@/store/ui";
import { hasUsage, headlineWindow, orderReports, primaryReport, usageTone } from "./headline";
import { reportOnAccount, useLiveUsage } from "./liveUsage";
import { hideLiveUsage } from "./liveUsagePref";
import { LiveUsagePanel } from "./LiveUsagePanel";
import { UsageBar } from "./UsageBar";
import { USAGE_TEXT } from "./UsageWindowRow";

/** The agent of the session in front, "" for a plain terminal. */
function useCurrentAgent(): string {
  return useUI((s) => {
    const session = workingSession(s);
    return session?.adapterId || session?.agentCli || "";
  });
}

/** The account it runs on, "" for the agent's own login. */
const useCurrentAccount = () => useUI((s) => workingSession(s)?.accountId ?? "");

/**
 * How much of a plan is left, at a glance: the agent in front, or the fullest
 * plan when it has none. Opens onto every agent's limits. Whether it is in a
 * bar at all is the bar's to say.
 */
export function LiveUsagePill() {
  const [open, setOpen] = useState(false);
  const { side, align } = useBarPlacement();
  const { reports: all, accounts, updatedAt, syncingAdapterIds } = useLiveUsage();
  const currentId = useCurrentAgent();
  const accountId = useCurrentAccount();
  // The session in front may be on another account than new ones get.
  const reports = useMemo(
    () => all.map((r) => (r.adapterId === currentId ? reportOnAccount(r, accounts, accountId) : r)),
    [all, accounts, currentId, accountId]
  );
  const ordered = useMemo(() => orderReports(reports.filter(hasUsage), currentId), [reports, currentId]);
  const primary = useMemo(() => primaryReport(reports, currentId), [reports, currentId]);
  const headline = headlineWindow(primary?.limits?.windows);
  const percent = Math.round(headline?.usedPercent ?? 0);
  const label = primary && headline ? `${primary.name}: ${headline.label}, ${percent}% used` : "Live usage";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={label}
        title={label}
        className={cn(
          "titlebar-no-drag inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md text-xs text-muted-foreground transition-colors hover:bg-hover hover:text-foreground focus-ring data-[state=open]:bg-accent",
          primary ? "px-2" : "w-7 justify-center"
        )}
      >
        {primary ? (
          <>
            <AgentIcon agent={primary.adapterId} className="size-3.5" />
            <UsageBar percent={percent} className="w-7" />
            <span className={cn("tabular-nums", USAGE_TEXT[usageTone(percent)])}>{percent}%</span>
          </>
        ) : (
          <BarChart3 className="size-4" />
        )}
      </PopoverTrigger>
      <PopoverContent side={side} align={align} className="flex w-80 flex-col">
        <LiveUsagePanel
          reports={ordered}
          updatedAt={updatedAt}
          syncingIds={syncingAdapterIds}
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
