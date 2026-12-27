import { ComposerModePicker } from "./composer/ComposerModePicker";
import { chooseField, type ChatChoices } from "./chatChoices";

type ChatModeChoiceProps = {
  value: ChatChoices;
  onChange: (next: ChatChoices) => void;
  disabled?: boolean;
  /** Offers leaving it unset, and says what happens then. */
  unsetLabel?: string;
};

/**
 * How much the agent may do without asking, for a chat not started yet.
 */
export function ChatModeChoice({ value, onChange, disabled, unsetLabel }: ChatModeChoiceProps) {
  return (
    <ComposerModePicker
      mode={value.permissionMode}
      disabled={disabled}
      unsetLabel={unsetLabel}
      onChange={(mode) => onChange(chooseField(value, "permissionMode", mode))}
    />
  );
}
