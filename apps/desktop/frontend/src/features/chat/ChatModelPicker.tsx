import { memo, useMemo } from "react";
import { Check, ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { AgentIcon, agentLabel } from "@/features/sidebar/AgentIcon";
import type { ChatModelOption, ChatProviderModels } from "./types";

const SECTION_LABEL = "px-2 pb-1 pt-1.5 text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground/80";

type ModelRowProps = { model: ChatModelOption; selected?: boolean; onPick: () => void };

function ModelRow({ model, selected, onPick }: ModelRowProps) {
  return (
    <DropdownMenuItem onClick={onPick} className="items-start py-1.5">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[12px] font-medium text-foreground">{model.label}</span>
        {model.description ? (
          <span className="line-clamp-2 text-[11px] leading-snug text-muted-foreground">{model.description}</span>
        ) : null}
      </span>
      {selected ? <Check className="mt-0.5 size-3.5 shrink-0" /> : null}
    </DropdownMenuItem>
  );
}

type ChatModelPickerProps = {
  adapterId: string;
  models: ChatModelOption[];
  providers: ChatProviderModels[];
  currentModelId?: string;
  disabled?: boolean;
  allowSwitchProvider?: boolean;
  triggerClassName: string;
  /** A model of this agent: switches in place. */
  onSelectModel: (modelId: string) => void;
  /** Another agent: the chat continues with it in this same session. */
  onSwitchProvider?: (adapterId: string, modelId: string) => void;
};

/**
 * The chat's model. This agent's models come first; other agents sit apart
 * under "Switch agent", where picking one continues this chat with that
 * agent.
 */
export const ChatModelPicker = memo(function ChatModelPicker({
  adapterId,
  models,
  providers,
  currentModelId,
  disabled,
  allowSwitchProvider = true,
  triggerClassName,
  onSelectModel,
  onSwitchProvider,
}: ChatModelPickerProps) {
  const otherAgents = useMemo(() => {
    if (!allowSwitchProvider || !onSwitchProvider) return [];
    return providers.filter((p) => p.adapterId !== adapterId && p.supportsChat && (p.installed || p.available));
  }, [providers, adapterId, allowSwitchProvider, onSwitchProvider]);

  // With nothing chosen the agent runs its default, which it lists first.
  const current = currentModelId ? models.find((m) => m.id === currentModelId) : models[0];
  const agentName = providers.find((p) => p.adapterId === adapterId)?.name || (adapterId ? agentLabel(adapterId) : "Agent");
  const label = current?.label || currentModelId || agentName;

  if (models.length === 0 && otherAgents.length === 0) {
    return (
      <span className="inline-flex h-7 items-center gap-1.5 px-1.5 text-[12.5px] text-muted-foreground">
        {adapterId ? <AgentIcon agent={adapterId} className="size-3.5" /> : null}
        <span className="max-w-[11rem] truncate">{label}</span>
      </span>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger disabled={disabled} aria-label="Model" title="Model" className={triggerClassName}>
        {adapterId ? <AgentIcon agent={adapterId} className="size-3.5 shrink-0" /> : null}
        <span className="max-w-[11rem] truncate">{label}</span>
        <ChevronDown className="size-3 shrink-0" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="top" className="max-h-[min(70vh,28rem)] w-72 overflow-y-auto">
        <DropdownMenuGroup>
          <DropdownMenuLabel className={`flex items-center gap-1.5 ${SECTION_LABEL}`}>
            {adapterId ? <AgentIcon agent={adapterId} className="size-3" /> : null}
            <span className="truncate">{agentName}</span>
          </DropdownMenuLabel>
          {models.length > 0 ? (
            models.map((m) => (
              <ModelRow key={m.id} model={m} selected={m.id === current?.id} onPick={() => onSelectModel(m.id)} />
            ))
          ) : (
            <ModelRow model={{ id: "", label: "Default model" }} selected onPick={() => onSelectModel("")} />
          )}
        </DropdownMenuGroup>

        {otherAgents.length > 0 ? (
          <DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className={SECTION_LABEL}>Switch agent</DropdownMenuLabel>
            {otherAgents.map((agent) => {
              const agentModels = agent.models || [];
              return (
                <DropdownMenuSub key={agent.adapterId}>
                  <DropdownMenuSubTrigger className="gap-2 py-1.5 text-[12px]">
                    <AgentIcon agent={agent.adapterId} className="size-3.5 shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{agent.name}</span>
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent className="max-h-[min(70vh,28rem)] w-64 overflow-y-auto">
                    {agentModels.length > 0 ? (
                      agentModels.map((m) => (
                        <ModelRow key={m.id} model={m} onPick={() => onSwitchProvider?.(agent.adapterId, m.id)} />
                      ))
                    ) : (
                      <ModelRow
                        model={{ id: "", label: "Default model" }}
                        onPick={() => onSwitchProvider?.(agent.adapterId, "")}
                      />
                    )}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              );
            })}
          </DropdownMenuGroup>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
});
