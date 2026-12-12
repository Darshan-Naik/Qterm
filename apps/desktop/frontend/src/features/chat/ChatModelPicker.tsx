import { useMemo } from "react";
import { Check, ChevronDown } from "lucide-react";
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
import { cn } from "@/lib/utils";
import type { ChatModelOption, ChatProviderModels } from "./types";

const TRIGGER_CLASS =
  "inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12px] text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50";

/**
 * Multi-provider model picker for the chat composer.
 * Lists the active agent's models with descriptions first, followed by other
 * installed/available providers so users can switch agent + model in one pick.
 */
export function ChatModelPicker({
  adapterId,
  models,
  providers,
  currentModelId,
  disabled,
  allowSwitchProvider = true,
  onSelectModel,
  onSwitchProvider,
}: {
  adapterId: string;
  models: ChatModelOption[];
  providers: ChatProviderModels[];
  currentModelId?: string;
  disabled?: boolean;
  allowSwitchProvider?: boolean;
  onSelectModel: (modelId: string) => void;
  onSwitchProvider?: (adapterId: string, modelId: string) => void;
}) {
  const currentProvider = useMemo(
    () => providers.find((p) => p.adapterId === adapterId) || null,
    [providers, adapterId]
  );

  const otherProviders = useMemo(() => {
    if (!allowSwitchProvider || !onSwitchProvider) return [];
    return providers.filter((p) => p.adapterId !== adapterId && (p.installed || p.available));
  }, [providers, adapterId, allowSwitchProvider, onSwitchProvider]);

  const activeModel = useMemo(() => {
    if (!models.length) return undefined;
    if (currentModelId) {
      return models.find((m) => m.id === currentModelId);
    }
    return models[0];
  }, [models, currentModelId]);

  const triggerLabel =
    activeModel?.label ||
    (currentModelId ? currentModelId : currentProvider?.name || (adapterId ? agentLabel(adapterId) : "Default"));

  const canOpen = models.length > 0 || otherProviders.length > 0;
  if (!canOpen) {
    return triggerLabel ? (
      <span className="inline-flex h-7 items-center gap-1.5 px-2 text-[12px] text-muted-foreground">
        {adapterId ? <AgentIcon agent={adapterId} className="size-3.5" /> : null}
        <span className="max-w-[11rem] truncate">{triggerLabel}</span>
      </span>
    ) : null;
  }

  const currentProviderName = currentProvider?.name || (adapterId ? agentLabel(adapterId) : "Agent");

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        aria-label="Model and provider"
        title="Model and provider"
        className={TRIGGER_CLASS}
      >
        {adapterId ? <AgentIcon agent={adapterId} className="size-3.5 shrink-0" /> : null}
        <span className="max-w-[11rem] truncate font-medium text-foreground/85">{triggerLabel}</span>
        <ChevronDown className="size-3 shrink-0 opacity-60" />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        side="top"
        className="w-76 max-h-[min(70vh,28rem)] overflow-y-auto"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
            {adapterId ? <AgentIcon agent={adapterId} className="size-3.5" /> : null}
            <span className="truncate">{currentProviderName}</span>
          </DropdownMenuLabel>
          {models.length > 0 ? (
            models.map((m) => {
              const selected = currentModelId ? m.id === currentModelId : m.id === models[0]?.id;
              return (
                <DropdownMenuItem
                  key={m.id}
                  onClick={() => onSelectModel(m.id)}
                  className={cn("items-start py-1.5", selected && "bg-accent/55")}
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-[12px] font-medium text-foreground">{m.label}</span>
                    {m.description ? (
                      <span className="line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                        {m.description}
                      </span>
                    ) : null}
                  </span>
                  {selected ? <Check className="mt-0.5 size-3.5 shrink-0 text-primary" /> : null}
                </DropdownMenuItem>
              );
            })
          ) : (
            <DropdownMenuItem
              onClick={() => onSelectModel("")}
              className="items-start py-1.5"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[12px] font-medium text-foreground">Default model</span>
                <span className="text-[11px] text-muted-foreground">
                  Uses the agent's active default model
                </span>
              </span>
              <Check className="mt-0.5 size-3.5 shrink-0 text-primary" />
            </DropdownMenuItem>
          )}
        </DropdownMenuGroup>

        {otherProviders.map((provider) => {
          const providerModels = provider.models || [];
          return (
            <DropdownMenuGroup key={provider.adapterId}>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                <AgentIcon agent={provider.adapterId} className="size-3.5 shrink-0" />
                <span className="truncate text-foreground/85">{provider.name}</span>
                <span className="ml-auto shrink-0 text-[10px] font-normal text-muted-foreground/75">
                  hands chat over
                </span>
              </DropdownMenuLabel>
              {providerModels.length > 0 ? (
                providerModels.map((m) => (
                  <DropdownMenuItem
                    key={`${provider.adapterId}:${m.id}`}
                    onClick={() => onSwitchProvider?.(provider.adapterId, m.id)}
                    className="items-start py-1.5"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-[12px] font-medium text-foreground">{m.label}</span>
                      {m.description ? (
                        <span className="line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                          {m.description}
                        </span>
                      ) : null}
                    </span>
                  </DropdownMenuItem>
                ))
              ) : (
                <DropdownMenuItem
                  onClick={() => onSwitchProvider?.(provider.adapterId, "")}
                  className="items-start py-1.5"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-[12px] font-medium text-foreground">Default model</span>
                    <span className="text-[11px] text-muted-foreground">
                      Starts on {provider.name}'s default model
                    </span>
                  </span>
                </DropdownMenuItem>
              )}
            </DropdownMenuGroup>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
