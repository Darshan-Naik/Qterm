import { memo, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bot, ChevronDown, Zap } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { effortLabel } from "@/features/chat/composer/effortLabel";
import { useAgentModels } from "@/features/chat/useAgentModels";
import { useAllChatDefaults } from "@/features/chat/useChatDefaults";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import type { AgentAdapter } from "@/hooks/useAgentAdapters";
import { providerLabel } from "@/lib/providers";
import { cn } from "@/lib/utils";
import { AgentModelList } from "./AgentModelList";
import { DoubleSpark } from "./DoubleSpark";
import type { AgentPick, ChatBoosts, PickerModel } from "./modelRows";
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
  /** What is turned on for this chat, where it can be: faster answers, ultracode. */
  boosts?: ChatBoosts;
  onBoosts?: (next: ChatBoosts) => void;
  /** Why the other agents can't be switched to now. */
  switchBlocked?: string;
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
  /**
   * Opens inside this element, in the page's flow, instead of floating: for a
   * window that only hugs its content, where a popover would be cut off. Null
   * until the element is there.
   */
  inlineIn?: HTMLElement | null;
  /** An agent that would open in a terminal, where the model and effort are its own to pick. */
  inTerminal?: (adapterId: string) => boolean;
};

const LOOKS = {
  bare: "h-7 rounded-md px-1.5 hover:bg-hover aria-expanded:bg-accent",
  field:
    "h-8 rounded-md border border-input px-2.5 hover:bg-hover aria-expanded:bg-accent",
};

const NO_MODELS: readonly PickerModel[] = [];

/**
 * Which agent, on which model, thinking how hard: one popover with all three in
 * view. Agents down the side, the models of the one being looked at beside
 * them, and the effort levels in a column of their own, always. Looking at
 * another agent changes nothing until one of its models is picked; a level
 * chosen there first goes with that model. The level in force is carried from
 * one pick to the next, as the nearest the new model has.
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
  boosts,
  onBoosts,
  switchBlocked,
  note,
  disabled,
  align = "end",
  look = "bare",
  side = look === "field" ? "bottom" : "top",
  className,
  control,
  inlineIn,
  inTerminal,
}: AgentModelPickerProps) {
  const [ownSearch, setOwnSearch] = useState<string | null>(null);
  const search = control ? control.search : ownSearch;
  const setSearch = control?.setSearch ?? setOwnSearch;
  const open = search !== null;
  const known = useAgentModels();
  const defaults = useAllChatDefaults();

  const { modelsOf, modelInForce } = useMemo(() => {
    const modelsOf = (adapterId: string): readonly PickerModel[] => {
      if (inTerminal?.(adapterId)) return NO_MODELS;
      return (adapterId === value?.adapterId && own?.length ? own : known[adapterId]) ?? NO_MODELS;
    };
    // The pick, then what a new chat of that agent uses, then what it lists first.
    const modelInForce = (adapterId: string): PickerModel | null => {
      const id = (adapterId === value?.adapterId && value.model) || defaults[adapterId]?.model;
      const models = modelsOf(adapterId);
      return models.find((m) => m.id === id) ?? (id ? null : (models[0] ?? null));
    };
    return { modelsOf, modelInForce };
  }, [value?.adapterId, value?.model, own, known, defaults, inTerminal]);

  const agentName = value ? (agents.find((a) => a.id === value.adapterId)?.name ?? providerLabel(value.adapterId)) : "";
  const unset = withDefault && !value?.model;
  const model = value && !unset ? modelInForce(value.adapterId) : null;
  const effort =
    value?.effort || (unset ? undefined : (value && defaults[value.adapterId]?.effort) || model?.defaultEffort);
  const label = value ? (model?.label ?? value.model ?? agentName) : emptyLabel;
  // What was in force before a model with no levels, for the one after it.
  const [heldEffort, setHeldEffort] = useState<string>();
  const effortInForce = model && !model.efforts?.length ? undefined : effort;

  const triggerRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  // A click anywhere outside closes the picker, even when a host control stops click propagation.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      const panel = inlineIn ?? contentRef.current;
      if (panel?.contains(target) || triggerRef.current?.contains(target)) return;
      setSearch(null);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, [open, inlineIn, setSearch]);
  const backToText = () => control?.inputRef?.current?.focus();

  const trigger = {
    type: "button" as const,
    disabled,
    "aria-label": "Agent, model and effort",
    title: value ? `${agentName}${label === agentName ? "" : ` · ${label}`}` : "Agent, model and effort",
    className: cn(
      "inline-flex min-w-0 shrink cursor-pointer items-center gap-1.5 text-sm text-foreground transition-colors focus-ring disabled:pointer-events-none disabled:opacity-50",
      LOOKS[look],
      className
    ),
    children: (
      <>
        {value ? (
          <AgentIcon agent={value.adapterId} className="size-3.5 shrink-0" />
        ) : (
          <Bot className="size-3.5 shrink-0 text-muted-foreground" />
        )}
        {/* In a narrow box (a side pane) the effort goes first, then the name. */}
        <span className="max-w-[12rem] truncate @max-[20rem]:hidden">{label}</span>
        {effortInForce ? (
          <span className="shrink-0 text-muted-foreground @max-[25rem]:hidden">{effortLabel(effortInForce)}</span>
        ) : null}
        {boosts?.speed && model?.speeds?.some((speed) => speed.id === boosts.speed) ? (
          <Zap aria-label="Fast" className="size-3 shrink-0 fill-current text-muted-foreground" />
        ) : null}
        {boosts?.ultracode && model?.ultracode ? (
          <DoubleSpark aria-label="Ultracode" className="size-3 shrink-0 text-muted-foreground" />
        ) : null}
        <ChevronDown className={cn("size-3 shrink-0", look === "bare" && "narrow:hidden", look === "field" && "ml-auto opacity-70")} />
      </>
    ),
  };

  const list = open ? (
    <AgentModelList
      agents={agents}
      value={value}
      modelsOf={modelsOf}
      modelInForce={modelInForce}
      withDefault={withDefault}
      effort={effortInForce}
      heldEffort={heldEffort}
      usualEffort={(adapterId) => defaults[adapterId]?.effort}
      boosts={boosts}
      onBoosts={onBoosts}
      switchBlocked={switchBlocked}
      note={note}
      emptyLabel={emptyLabel}
      onChange={(next, part) => {
        setHeldEffort(next.effort ?? effortInForce ?? heldEffort);
        onChange(next, part);
      }}
      onClear={onClear}
      inTerminal={inTerminal}
      initialQuery={search}
      canManage={inlineIn === undefined}
      onDone={() => {
        setSearch(null);
        if (inlineIn) backToText();
      }}
    />
  ) : null;

  if (inlineIn !== undefined) {
    return (
      <>
        <button ref={triggerRef} aria-expanded={open} onClick={() => setSearch(open ? null : "")} {...trigger} />
        {inlineIn && list
          ? createPortal(
              <div
                // Its keys and clicks are its own, not the box's it is drawn in.
                onClick={(event) => event.stopPropagation()}
                onKeyDown={(event) => {
                  event.stopPropagation();
                  if (event.key !== "Escape") return;
                  event.preventDefault();
                  setSearch(null);
                  backToText();
                }}
                className="mt-1.5 overflow-hidden rounded-xl border border-border bg-popover text-xs text-popover-foreground"
              >
                {list}
              </div>,
              inlineIn
            )
          : null}
      </>
    );
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => setSearch(next ? "" : null)}
      // In a dialog, which would otherwise keep the wheel from its list.
      modal={look === "field"}
    >
      <PopoverTrigger ref={triggerRef} {...trigger} />
      <PopoverContent
        ref={contentRef}
        align={align}
        side={side}
        aria-label="Agent, model and effort"
        className="w-[22.25rem] max-w-(--radix-popover-content-available-width)"
        onCloseAutoFocus={(e) => {
          if (!control?.inputRef?.current) return;
          e.preventDefault();
          backToText();
        }}
      >
        {list}
      </PopoverContent>
    </Popover>
  );
});
