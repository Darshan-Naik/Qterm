import { AgentIcon } from "@/features/sidebar/AgentIcon";
import type { AgentAdapter } from "@/hooks/useAgentAdapters";
import { cn } from "@/lib/utils";
import type { AgentUsageReport } from "./types";
import { UsagePercent } from "./UsagePercent";

type UsageAgentTabsProps = {
  agents: readonly AgentAdapter[];
  reports: readonly AgentUsageReport[];
  value: string;
  onChange: (adapterId: string) => void;
};

/** The agents side by side, each with how full its plan is, while they fit in a row. */
export function UsageAgentTabs({ agents, reports, value, onChange }: UsageAgentTabsProps) {
  return (
    <div role="tablist" aria-label="Agent" className="flex flex-wrap items-center gap-1.5">
      {agents.map((agent) => {
        const selected = agent.id === value;
        return (
          <button
            key={agent.id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onChange(agent.id)}
            className={cn(
              "inline-flex h-8 cursor-pointer items-center gap-2 rounded-md border px-2.5 text-xs font-medium transition-colors focus-ring",
              selected
                ? "border-border bg-accent text-foreground"
                : "border-border/50 bg-card/30 text-muted-foreground hover:bg-hover hover:text-foreground"
            )}
          >
            <AgentIcon agent={agent.id} className="size-3.5 shrink-0" />
            {agent.name}
            <UsagePercent report={reports.find((r) => r.adapterId === agent.id)} />
          </button>
        );
      })}
    </div>
  );
}
