import { ChatModelPicker } from "./ChatModelPicker";
import { ComposerEffortPicker } from "./composer/ComposerEffortPicker";
import { chooseField, chooseModel, resolveChoiceModel, type ChatChoices } from "./chatChoices";
import { useAgentModels } from "./useAgentModels";

const TRIGGER_CLASS =
  "inline-flex h-7 items-center gap-1 rounded-md px-1.5 text-[12.5px] text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50";

type ChatModelChoiceProps = {
  adapterId: string;
  value: ChatChoices;
  onChange: (next: ChatChoices) => void;
  disabled?: boolean;
};

/**
 * Model and reasoning effort for a chat not started yet: the composer's own
 * pickers, describing a choice the caller applies once the session exists.
 */
export function ChatModelChoice({ adapterId, value, onChange, disabled }: ChatModelChoiceProps) {
  const known = useAgentModels(Boolean(adapterId));
  const models = known[adapterId] ?? [];
  const current = resolveChoiceModel(models, value);
  const efforts = current?.efforts ?? [];
  return (
    <>
      <ChatModelPicker
        adapterId={adapterId}
        models={models}
        providers={[]}
        currentModelId={value.model}
        disabled={disabled}
        allowSwitchProvider={false}
        triggerClassName={TRIGGER_CLASS}
        onSelectModel={(id) =>
          onChange(chooseModel(value, id ? models.find((m) => m.id === id) ?? { id } : null))
        }
      />
      {efforts.length > 0 ? (
        <ComposerEffortPicker
          effort={value.effort}
          efforts={efforts}
          defaultEffort={current?.defaultEffort}
          disabled={disabled}
          triggerClassName={TRIGGER_CLASS}
          onChange={(effort) => onChange(chooseField(value, "effort", effort))}
        />
      ) : null}
    </>
  );
}
