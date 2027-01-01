import { Check } from "lucide-react";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { cn } from "@/lib/utils";

type ModelOptionProps = {
  label: string;
  /** On hover; under the name as well when `described`. */
  description?: string;
  described?: boolean;
  /** Whose it is, where several agents' are listed together. */
  agentId?: string;
  selected: boolean;
  highlighted?: boolean;
  disabled?: boolean;
  onHover?: () => void;
  onPick: () => void;
};

/** One model in the picker. */
export function ModelOption({
  label,
  description,
  described = false,
  agentId,
  selected,
  highlighted = false,
  disabled,
  onHover,
  onPick,
}: ModelOptionProps) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      title={description}
      data-highlighted={highlighted}
      disabled={disabled}
      onMouseMove={onHover}
      onClick={onPick}
      className={cn(
        "flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left transition-colors focus-ring-inset disabled:pointer-events-none disabled:opacity-45",
        highlighted && "bg-accent",
        // The highlight follows the pointer where there is one.
        !onHover && "hover:bg-hover"
      )}
    >
      {agentId ? <AgentIcon agent={agentId} className="mt-0.5 size-3.5 shrink-0" /> : null}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-xs font-medium">{label}</span>
        {described && description ? <span className="truncate text-meta text-muted-foreground">{description}</span> : null}
      </span>
      {selected ? <Check className="mt-0.5 size-3.5 shrink-0 text-primary" /> : null}
    </button>
  );
}
