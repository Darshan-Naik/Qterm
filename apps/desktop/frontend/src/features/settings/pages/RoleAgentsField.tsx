import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AgentModelPicker, type AgentPick } from "@/features/agent-choices";
import type { AgentAdapter } from "@/hooks/useAgentAdapters";

type RoleAgentsFieldProps = {
  /** The first is what it runs on; the rest take over from it, in order. */
  value: AgentPick[];
  /** Those that can be on a team. */
  agents: AgentAdapter[];
  isLead: boolean;
  onChange: (next: AgentPick[]) => void;
};

/** What a role runs on. No agent leaves it to the lead. */
export function RoleAgentsField({ value, agents, isLead, onChange }: RoleAgentsFieldProps) {
  // An agent is listed once: it can't take over from itself.
  const free = (at: number) => agents.filter((a) => !value.some((pick, i) => i !== at && pick.adapterId === a.id));
  const left = free(-1);
  const next = left.find((a) => a.installed) ?? left[0];
  return (
    <div className="space-y-1">
      <span className="block text-[11px] text-muted-foreground">Runs on</span>
      <div className="flex flex-wrap items-center gap-1.5">
        {value.length === 0 ? (
          <AgentModelPicker
            look="field"
            align="start"
            agents={agents}
            value={null}
            withDefault
            emptyLabel={isLead ? "Default agent" : "Lead decides"}
            onChange={(pick) => onChange([pick])}
          />
        ) : null}
        {value.map((pick, i) => (
          <span key={pick.adapterId} className="inline-flex items-center gap-1.5">
            {i > 0 ? <span className="text-[11px] text-muted-foreground">then</span> : null}
            <AgentModelPicker
              look="field"
              align="start"
              agents={free(i)}
              value={pick}
              withDefault
              onChange={(changed) => onChange(value.map((old, at) => (at === i ? changed : old)))}
            />
            <button
              type="button"
              aria-label="Remove agent"
              title="Remove"
              onClick={() => onChange(value.filter((_, at) => at !== i))}
              className="flex size-6 cursor-pointer items-center justify-center rounded text-muted-foreground transition-colors hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          </span>
        ))}
        {value.length > 0 && next ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="gap-1 text-[12px] text-muted-foreground"
            title="Takes over when the one before it can't go on"
            onClick={() => onChange([...value, { adapterId: next.id }])}
          >
            <Plus className="size-3.5" />
            Fallback
          </Button>
        ) : null}
      </div>
    </div>
  );
}
