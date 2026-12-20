import { memo, useEffect, useMemo, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AgentIcon, agentLabel } from "@/features/sidebar/AgentIcon";
import { fuzzyMatches } from "@/lib/fuzzy";
import { ComposerNextTurnLabel } from "./composer/ComposerNextTurnLabel";
import type { ChatModelOption, ChatProviderModels } from "./types";

const SECTION_LABEL =
  "flex items-center gap-1.5 px-2 pb-1 pt-1.5 text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground/80";

type ModelRowProps = {
  model: ChatModelOption;
  selected?: boolean;
  disabled?: boolean;
  onPick: () => void;
};

function ModelRow({ model, selected, disabled, onPick }: ModelRowProps) {
  return (
    <DropdownMenuItem disabled={disabled} onSelect={onPick} className="items-start py-1.5">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[12px] font-medium text-foreground">{model.label}</span>
        {model.description ? (
          <span className="line-clamp-1 text-[11px] leading-snug text-muted-foreground">
            {model.description}
          </span>
        ) : null}
      </span>
      {selected ? <Check className="mt-0.5 size-3.5 shrink-0 text-primary" /> : null}
    </DropdownMenuItem>
  );
}

type ProviderGroup = {
  adapterId: string;
  name: string;
  isCurrent: boolean;
  models: ChatModelOption[];
};

type ChatModelPickerProps = {
  adapterId: string;
  models: ChatModelOption[];
  providers: ChatProviderModels[];
  currentModelId?: string;
  disabled?: boolean;
  allowSwitchProvider?: boolean;
  /** True once conversation turns exist (switching provider hands off context). */
  hasConversation?: boolean;
  /** Mid-turn on an agent that only changes model from the next turn. */
  nextTurnOnly?: boolean;
  /** Mid-turn: another agent can't take over until the turn is stopped. */
  disableProviderSwitch?: boolean;
  triggerClassName: string;
  /** A model of this agent: switches in place. */
  onSelectModel: (modelId: string) => void;
  /** Another agent: switches provider and model seamlessly in this same session. */
  onSwitchProvider?: (adapterId: string, modelId: string) => void;
};

/**
 * Unified searchable model & provider switcher (T3 Chat style): every enabled
 * provider's models live in one flat grouped list so switching models or
 * providers is a single click from any session.
 */
export const ChatModelPicker = memo(function ChatModelPicker({
  adapterId,
  models,
  providers,
  currentModelId,
  disabled,
  allowSwitchProvider = true,
  hasConversation = false,
  nextTurnOnly = false,
  disableProviderSwitch = false,
  triggerClassName,
  onSelectModel,
  onSwitchProvider,
}: ChatModelPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const hasAgent = Boolean(adapterId && adapterId !== "plain");
  // Build ordered provider groups: active provider first, then every other enabled chat provider.
  const groups = useMemo<ProviderGroup[]>(() => {
    const out: ProviderGroup[] = [];
    const currentName =
      providers.find((p) => p.adapterId === adapterId)?.name ||
      (hasAgent ? agentLabel(adapterId) : "Select agent");

    if (hasAgent) {
      out.push({
        adapterId,
        name: currentName,
        isCurrent: true,
        models: models.length > 0 ? models : [{ id: "", label: "Default model" }],
      });
    }

    if (allowSwitchProvider && onSwitchProvider) {
      for (const p of providers) {
        if (hasAgent && p.adapterId === adapterId) continue;
        if (!p.supportsChat || (!p.installed && !p.available)) continue;
        const pModels = p.models && p.models.length > 0 ? p.models : [{ id: "", label: "Default model" }];
        out.push({
          adapterId: p.adapterId,
          name: p.name || agentLabel(p.adapterId),
          isCurrent: false,
          models: pModels,
        });
      }
    }
    return out;
  }, [adapterId, hasAgent, models, providers, allowSwitchProvider, onSwitchProvider]);

  const trimmed = query.trim();
  const filteredGroups = useMemo(() => {
    if (!trimmed) return groups;
    return groups
      .map((g) => {
        if (fuzzyMatches(trimmed, g.name) || fuzzyMatches(trimmed, g.adapterId)) {
          return g;
        }
        const matched = g.models.filter(
          (m) =>
            fuzzyMatches(trimmed, m.label) ||
            fuzzyMatches(trimmed, m.id) ||
            (m.description ? fuzzyMatches(trimmed, m.description) : false)
        );
        return { ...g, models: matched };
      })
      .filter((g) => g.models.length > 0);
  }, [groups, trimmed]);

  // With nothing chosen the agent runs its default, which it lists first.
  const current = hasAgent ? (currentModelId ? models.find((m) => m.id === currentModelId) : models[0]) : undefined;
  const agentName =
    providers.find((p) => p.adapterId === adapterId)?.name ||
    (hasAgent ? agentLabel(adapterId) : "Select agent");
  const label = hasAgent ? current?.label || currentModelId || agentName : "Select agent";

  const totalModels = groups.reduce((sum, g) => sum + g.models.length, 0);
  // With no agent of its own there's nothing to pick but another agent.
  const triggerDisabled = disabled || (!hasAgent && disableProviderSwitch);
  const triggerTitle =
    !hasAgent && disableProviderSwitch
      ? "Stop the agent to switch agents"
      : nextTurnOnly
        ? "Model (applies to next turn)"
        : "Model";
  const showSearch = totalModels > 5 || groups.length > 1;

  if (groups.length === 0) {
    return (
      <span className="inline-flex h-7 items-center gap-1.5 px-1.5 text-[12.5px] text-muted-foreground">
        {adapterId ? <AgentIcon agent={adapterId} className="size-3.5" /> : null}
        <span className="max-w-[11rem] truncate">{label}</span>
      </span>
    );
  }

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger
        disabled={triggerDisabled}
        aria-label="Model"
        title={triggerTitle}
        className={triggerClassName}
      >
        {adapterId ? <AgentIcon agent={adapterId} className="size-3.5 shrink-0" /> : null}
        <span className="max-w-[11rem] truncate">{label}</span>
        <ChevronDown className="size-3 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        side="top"
        className="flex max-h-[min(70vh,28rem)] w-80 flex-col"
      >
        {showSearch ? (
          <>
            <div
              className="flex shrink-0 items-center gap-1.5 rounded-sm px-2 py-1.5"
              onPointerDown={(e) => e.stopPropagation()}
              onPointerUp={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
            >
              <Search className="size-3.5 shrink-0 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search models…"
                className="min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground/70"
              />
            </div>
            <DropdownMenuSeparator className="shrink-0" />
          </>
        ) : null}

        {nextTurnOnly && hasAgent ? (
          <ComposerNextTurnLabel className="shrink-0" />
        ) : null}

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
          {filteredGroups.length === 0 ? (
            <div className="px-2 py-3 text-center text-[11.5px] text-muted-foreground">
              No matching models
            </div>
          ) : (
            filteredGroups.map((group, idx) => (
              <DropdownMenuGroup key={group.adapterId}>
                {idx > 0 ? <DropdownMenuSeparator className="mx-0" /> : null}
                <DropdownMenuLabel className={SECTION_LABEL}>
                  <AgentIcon agent={group.adapterId} className="size-3 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{group.name}</span>
                  {!group.isCurrent && (disableProviderSwitch || hasConversation) ? (
                    <span className="shrink-0 text-[9.5px] font-normal normal-case tracking-normal text-muted-foreground/75">
                      {disableProviderSwitch ? "Stop to switch" : "Handoff"}
                    </span>
                  ) : null}
                </DropdownMenuLabel>
                {group.models.map((m) => {
                  const selected = group.isCurrent && m.id === (current?.id ?? "");
                  return (
                    <ModelRow
                      key={`${group.adapterId}:${m.id}`}
                      model={m}
                      selected={selected}
                      disabled={!group.isCurrent && disableProviderSwitch}
                      onPick={() => {
                        setOpen(false);
                        if (group.isCurrent) {
                          onSelectModel(m.id);
                        } else {
                          onSwitchProvider?.(group.adapterId, m.id);
                        }
                      }}
                    />
                  );
                })}
              </DropdownMenuGroup>
            ))
          )}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
});
