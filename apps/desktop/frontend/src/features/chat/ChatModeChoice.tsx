import { ComposerModePicker } from "./composer/ComposerModePicker";
import { chooseField, type ChatChoices } from "./chatChoices";

type ChatModeChoiceProps = {
  value: ChatChoices;
  onChange: (next: ChatChoices) => void;
  disabled?: boolean;
};

/**
 * How much the agent may do without asking, for a chat not started yet.
 * Unset shows the agent's own starting mode.
 */
export function ChatModeChoice({ value, onChange, disabled }: ChatModeChoiceProps) {
  return (
    <ComposerModePicker
      mode={value.permissionMode}
      disabled={disabled}
      onChange={(mode) => onChange(chooseField(value, "permissionMode", mode))}
    />
  );
}
