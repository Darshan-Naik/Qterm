import { memo } from "react";
import { Check, ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ComposerNextTurnLabel } from "./ComposerNextTurnLabel";

const EFFORT_LABELS: Record<string, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra high",
  max: "Max",
};

/** Effort levels come from the agent as lowercase tokens ("xhigh"). */
export function effortLabel(level: string): string {
  return EFFORT_LABELS[level] ?? (level ? level.charAt(0).toUpperCase() + level.slice(1) : "");
}

type ComposerEffortPickerProps = {
  effort?: string;
  efforts: string[];
  /** What the agent runs with nothing chosen, when it says. */
  defaultEffort?: string;
  disabled?: boolean;
  /** Mid-turn on an agent that can't change it until the next turn. */
  nextTurnOnly?: boolean;
  triggerClassName: string;
  onChange: (effort: string) => void;
};

/** Reasoning effort for the current model. */
export const ComposerEffortPicker = memo(function ComposerEffortPicker({
  effort,
  efforts,
  defaultEffort,
  disabled,
  nextTurnOnly = false,
  triggerClassName,
  onChange,
}: ComposerEffortPickerProps) {
  const label = effort
    ? effortLabel(effort)
    : defaultEffort
      ? effortLabel(defaultEffort)
      : "Default effort";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        aria-label="Reasoning effort"
        title={nextTurnOnly ? "Reasoning effort (applies to next turn)" : "Reasoning effort"}
        className={triggerClassName}
      >
        <span className="truncate">{label}</span>
        <ChevronDown className="size-3 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="top" className="w-44">
        {nextTurnOnly ? <ComposerNextTurnLabel /> : null}
        <DropdownMenuItem onClick={() => onChange("")}>
          <span className="flex-1 text-[12px]">
            Default{defaultEffort ? ` (${effortLabel(defaultEffort)})` : ""}
          </span>
          {!effort ? <Check className="size-3.5 shrink-0" /> : null}
        </DropdownMenuItem>
        {efforts.map((level) => (
          <DropdownMenuItem key={level} onClick={() => onChange(level)}>
            <span className="flex-1 text-[12px]">{effortLabel(level)}</span>
            {effort === level ? <Check className="size-3.5 shrink-0" /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
});
