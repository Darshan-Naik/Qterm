import type { AgentAdapter } from "@/hooks/useAgentAdapters";
import { modeInForce } from "@/lib/permissionModes";
import { ComposerModePicker } from "./composer/ComposerModePicker";
import { chooseField, type ChatChoices } from "./chatChoices";
import { useAgentModels } from "./useAgentModels";
import { useAllChatDefaults } from "./useChatDefaults";

type ChatModeChoiceProps = {
  /** Whose chat it will be; absent where that is left open. */
  agent?: AgentAdapter;
  value: ChatChoices;
  onChange: (next: ChatChoices) => void;
  disabled?: boolean;
  /** Offers leaving it unset, and says what happens then. */
  unsetLabel?: string;
};

/**
 * How much the agent may do without asking, for a chat not started yet.
 */
export function ChatModeChoice({ agent, value, onChange, disabled, unsetLabel }: ChatModeChoiceProps) {
  const known = useAgentModels()[agent?.id ?? ""];
  const defaults = useAllChatDefaults()[agent?.id ?? ""];
  const id = value.model ?? defaults?.model;
  const model = id ? known?.find((m) => m.id === id) : known?.[0];
  const unset = !value.permissionMode && unsetLabel !== undefined;
  return (
    <ComposerModePicker
      mode={unset ? undefined : modeInForce(value.permissionMode || defaults?.permissionMode, agent?.permissionModes, model)}
      agentModes={agent?.permissionModes}
      model={model}
      disabled={disabled}
      unsetLabel={unsetLabel}
      onChange={(mode) => onChange(chooseField(value, "permissionMode", mode))}
    />
  );
}
