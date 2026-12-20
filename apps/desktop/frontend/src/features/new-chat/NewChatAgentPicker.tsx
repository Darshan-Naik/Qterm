import { ProviderPicker } from "@/features/provider-picker";
import type { AgentAdapter } from "@/hooks/useAgentAdapters";
import { cn } from "@/lib/utils";
import { NEW_CHAT_CHIP_CLASS } from "./chipClass";

type NewChatAgentPickerProps = {
  agents: AgentAdapter[];
  agent: AgentAdapter | undefined;
  defaultAdapterId?: string;
  onPick: (adapterId: string) => void;
  className?: string;
};

/** Which agent runs it; each row says whether its CLI is installed and signed in. */
export function NewChatAgentPicker({ agents, agent, defaultAdapterId, onPick, className }: NewChatAgentPickerProps) {
  return (
    <ProviderPicker
      providers={agents}
      value={agent?.id}
      onChange={onPick}
      defaultProviderId={defaultAdapterId}
      placeholder="No agent"
      align="end"
      side="top"
      disabled={agents.length === 0}
      triggerClassName={cn(NEW_CHAT_CHIP_CLASS, className)}
    />
  );
}
