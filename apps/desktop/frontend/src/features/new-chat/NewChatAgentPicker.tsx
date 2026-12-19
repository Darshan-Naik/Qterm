import { Check, ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import type { AgentAdapter } from "@/hooks/useAgentAdapters";
import { cn } from "@/lib/utils";
import { NEW_CHAT_CHIP_CLASS } from "./chipClass";

type NewChatAgentPickerProps = {
  agents: AgentAdapter[];
  agent: AgentAdapter | undefined;
  onPick: (adapterId: string) => void;
  className?: string;
};

/** Which agent runs it; one whose CLI is missing says so. */
export function NewChatAgentPicker({ agents, agent, onPick, className }: NewChatAgentPickerProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Agent"
        disabled={agents.length === 0}
        className={cn(NEW_CHAT_CHIP_CLASS, className)}
      >
        {agent ? <AgentIcon agent={agent.id} className="size-3.5 shrink-0" /> : null}
        <span className="truncate">{agent?.name ?? "No agent"}</span>
        <ChevronDown className="size-3 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="top" className="w-60">
        {agents.map((a) => (
          <DropdownMenuItem key={a.id} onSelect={() => onPick(a.id)} className="gap-2">
            <AgentIcon agent={a.id} className="size-3.5 shrink-0" />
            <span className="min-w-0 flex-1 truncate">{a.name}</span>
            {!a.installed ? (
              <span className="shrink-0 text-[11px] text-muted-foreground">Not installed</span>
            ) : null}
            {a.id === agent?.id ? <Check className="size-3.5 shrink-0 text-primary" /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
