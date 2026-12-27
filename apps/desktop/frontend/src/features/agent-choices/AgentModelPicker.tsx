import { memo, useMemo, useState } from "react";
import { Bot, ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { effortLabel } from "@/features/chat/composer/effortLabel";
import { useAgentModels } from "@/features/chat/useAgentModels";
import { useAllChatDefaults } from "@/features/chat/useChatDefaults";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import type { AgentAdapter } from "@/hooks/useAgentAdapters";
import { providerLabel } from "@/lib/providers";
import { cn } from "@/lib/utils";
import { AgentModelList } from "./AgentModelList";
import type { AgentPick, PickerModel } from "./modelRows";
import type { PickerControl } from "./useModelPicker";

export type PickedPart = "agent" | "model" | "effort";

export type AgentModelPickerProps = {
  agents: readonly AgentAdapter[];
  /** Null where nothing is picked: `emptyLabel` says what happens then. */
  value: AgentPick | null;
  onChange: (next: AgentPick, part: PickedPart) => void;
  /** Offered above the models, where not picking an agent is a choice too. */
  onClear?: () => void;
  emptyLabel?: string;
  /** Offers the agent's default model as a pick of its own, for work that starts later. */
  withDefault?: boolean;
  /** This chat's own list, fresher than what its agent last offered. */
  models?: readonly PickerModel[];
  /** Why the other agents can't be switched to now. */
  switchBlocked?: string;
  /** Said of the other agents, when moving to one does more than pick it. */
  switchNote?: string;
  /** A line at the top ("Applies to next turn"). */
  note?: string;
  disabled?: boolean;
  align?: "start" | "center" | "end";
  side?: "top" | "bottom";
  /** Outlined, as a form's field is; bare in a message box. */
  look?: "bare" | "field";
  className?: string;
  /** From useModelPicker, to open it from a prompt box. */
  control?: PickerControl;
};

const LOOKS = {
  bare: "h-7 rounded-md px-1.5 hover:bg-accent data-[state=open]:bg-accent",
  field:
    "h-9 rounded-lg border border-input/90 bg-background/60 px-2.5 shadow-xs hover:border-foreground/20 hover:bg-background/80",
};

const NO_MODELS: readonly PickerModel[] = [];

/**
 * Which agent, on which model, thinking how hard: one popover with all three in
 * view. Agents down the side, the models of the one being looked at beside
 * them, and the levels of the model in force along the bottom. Looking at
 * another agent's models changes nothing until one is picked.
 *
 * It only says what was picked. What that does (switch a running chat, set up a
 * new one, fill in a role) is the caller's.
 *
 * Memoised: beside a prompt box, keep its props stable so typing doesn't draw it.
 */
export const AgentModelPicker = memo(function AgentModelPicker({
  agents,
  value,
  onChange,
  onClear,
  emptyLabel = "Default agent",
  withDefault = false,
  models: own,
  switchBlocked,
  switchNote,
  note,
  disabled,
  align = "end",
  look = "bare",
  side = look === "field" ? "bottom" : "top",
  className,
  control,
}: AgentModelPickerProps) {
  const [ownSearch, setOwnSearch] = useState<string | null>(null);
  const search = control ? control.search : ownSearch;
  const setSearch = control?.setSearch ?? setOwnSearch;
  const open = search !== null;
  const known = useAgentModels();
  const defaults = useAllChatDefaults();

  const { modelsOf, modelInForce } = useMemo(() => {
    const modelsOf = (adapterId: string): readonly PickerModel[] =>
      (adapterId === value?.adapterId && own?.length ? own : known[adapterId]) ?? NO_MODELS;
    // The pick, then what a new chat of that agent uses, then what it lists first.
    const modelInForce = (adapterId: string): PickerModel | null => {
      const id = (adapterId === value?.adapterId && value.model) || defaults[adapterId]?.model;
      const models = modelsOf(adapterId);
      return models.find((m) => m.id === id) ?? (id ? null : (models[0] ?? null));
    };
    return { modelsOf, modelInForce };
  }, [value?.adapterId, value?.model, own, known, defaults]);

  const agentName = value ? (agents.find((a) => a.id === value.adapterId)?.name ?? providerLabel(value.adapterId)) : "";
  const unset = withDefault && !value?.model;
  const model = value && !unset ? modelInForce(value.adapterId) : null;
  const effort = value?.effort || (unset ? undefined : model?.defaultEffort);
  const label = value ? (model?.label ?? value.model ?? agentName) : emptyLabel;

  return (
    <Popover
      open={open}
      onOpenChange={(next) => setSearch(next ? "" : null)}
      // In a dialog, which would otherwise keep the wheel from its list.
      modal={look === "field"}
    >
      <PopoverTrigger
        type="button"
        disabled={disabled}
        aria-label="Agent, model and effort"
        title={value ? `${agentName}${label === agentName ? "" : ` · ${label}`}` : "Agent, model and effort"}
        className={cn(
          "inline-flex min-w-0 shrink cursor-pointer items-center gap-1.5 text-[12.5px] text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
          LOOKS[look],
          className
        )}
      >
        {value ? (
          <AgentIcon agent={value.adapterId} className="size-3.5 shrink-0" />
        ) : (
          <Bot className="size-3.5 shrink-0 text-muted-foreground" />
        )}
        {/* In a narrow box (a side pane) the effort goes first, then the name. */}
        <span className="max-w-[12rem] truncate @max-[20rem]:hidden">{label}</span>
        {effort && (value?.effort || model?.efforts?.length) ? (
          <span className="shrink-0 text-muted-foreground @max-[25rem]:hidden">{effortLabel(effort)}</span>
        ) : null}
        <ChevronDown className={cn("size-3 shrink-0", look === "field" && "ml-auto opacity-70")} />
      </PopoverTrigger>
      <PopoverContent
        align={align}
        side={side}
        aria-label="Agent, model and effort"
        className="w-[23rem]"
        onCloseAutoFocus={(e) => {
          if (!control?.inputRef?.current) return;
          e.preventDefault();
          control.inputRef.current.focus();
        }}
      >
        {open ? (
          <AgentModelList
            agents={agents}
            value={value}
            modelsOf={modelsOf}
            modelInForce={modelInForce}
            withDefault={withDefault}
            switchBlocked={switchBlocked}
            switchNote={switchNote}
            note={note}
            emptyLabel={emptyLabel}
            onChange={onChange}
            onClear={onClear}
            initialQuery={search}
            onDone={() => setSearch(null)}
          />
        ) : null}
      </PopoverContent>
    </Popover>
  );
});
