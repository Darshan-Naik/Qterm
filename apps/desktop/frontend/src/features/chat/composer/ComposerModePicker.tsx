import { memo, useMemo } from "react";
import { Check, ChevronDown, ShieldQuestion } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { ModeModel } from "@/lib/permissionModes";
import { MODE_LOOKS, modeOptions } from "./modeLooks";
import { NextTurnLabel } from "./NextTurnLabel";

type ComposerModePickerProps = {
  mode?: string;
  /** The modes the agent has; absent for all. */
  agentModes?: readonly string[];
  /** The model it runs on, which may rule some out. */
  model?: ModeModel;
  disabled?: boolean;
  /** Mid-turn, and the agent only takes this up on its next one. */
  nextTurnOnly?: boolean;
  /** Offers leaving it unset, and says what happens then. */
  unsetLabel?: string;
  onChange: (mode: string) => void;
};

/** How much the agent may do without asking. */
export const ComposerModePicker = memo(function ComposerModePicker({
  mode,
  agentModes,
  model,
  disabled,
  nextTurnOnly,
  unsetLabel,
  onChange,
}: ComposerModePickerProps) {
  const options = useMemo(() => modeOptions(agentModes, model), [agentModes, model]);
  const currentId = options.find((o) => o.id === (mode || "ask"))?.id ?? options[0].id;
  const current = { id: currentId, ...MODE_LOOKS[currentId] };
  const unset = !mode && unsetLabel !== undefined;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        aria-label="How much the agent may do without asking"
        title={unset ? undefined : nextTurnOnly ? `${current.hint} (applies to next turn)` : current.hint}
        className={cn(
          "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-[12.5px] font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
          unset ? "text-muted-foreground" : current.tone
        )}
      >
        {unset ? <ShieldQuestion className="size-3.5 shrink-0" /> : <current.Icon className="size-3.5 shrink-0" />}
        <span className="max-w-[7.5rem] truncate @max-[28rem]:sr-only">{unset ? unsetLabel : current.label}</span>
        <ChevronDown className="size-3 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="w-72">
        {nextTurnOnly ? <NextTurnLabel /> : null}
        {unsetLabel !== undefined ? (
          <DropdownMenuItem onClick={() => onChange("")} className="gap-2 py-1.5">
            <ShieldQuestion className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 text-[12px] font-medium text-foreground">{unsetLabel}</span>
            {unset ? <Check className="size-3.5 shrink-0" /> : null}
          </DropdownMenuItem>
        ) : null}
        {options.map((option) => (
          <DropdownMenuItem
            key={option.id}
            disabled={option.disabled}
            onClick={() => onChange(option.id)}
            className="items-start gap-2 py-1.5"
          >
            <option.Icon className={cn("mt-0.5 size-3.5 shrink-0", option.tone)} />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="text-[12px] font-medium text-foreground">{option.label}</span>
              <span className="text-[11px] leading-snug text-muted-foreground">{option.hint}</span>
            </span>
            {!unset && option.id === current.id ? <Check className="mt-0.5 size-3.5 shrink-0" /> : null}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
});
