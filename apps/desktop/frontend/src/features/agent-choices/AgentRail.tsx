import type { KeyboardEvent, Ref } from "react";
import { WithTooltip } from "@/components/ui/tooltip";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import type { AgentAdapter } from "@/hooks/useAgentAdapters";
import { cn } from "@/lib/utils";
import { ManageAgentsButton } from "./ManageAgentsButton";
import { moveFocus } from "./moveFocus";

type AgentRailProps = {
  agents: readonly AgentAdapter[];
  /** Whose models are being looked at. */
  shownId: string;
  /** The one picked. */
  pickedId?: string;
  onShow: (id: string) => void;
  /** Into the search, from the keyboard. */
  onLeave: () => void;
  railRef: Ref<HTMLDivElement>;
  /** Absent in a window with no Settings to open. */
  onManage?: () => void;
};

/** The agents down the side of the picker. */
export function AgentRail({ agents, shownId, pickedId, onShow, onLeave, railRef, onManage }: AgentRailProps) {
  // Its own keys, kept from the list's: up and down show the next agent, right goes to the search.
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === "Escape" || event.key === "Tab" || event.key === "Enter" || event.key === " ") return;
    event.stopPropagation();
    if (event.key === "ArrowRight") {
      event.preventDefault();
      onLeave();
      return;
    }
    const next = moveFocus(event.currentTarget, '[role="tab"]', event.key);
    if (!next) return;
    event.preventDefault();
    onShow(next.dataset.agentId ?? "");
  };
  return (
    // Scrolls without a bar, which would be as wide as the icons.
    <div className="flex w-10 shrink-0 flex-col items-center border-r border-border/60 bg-muted/20 pb-1.5">
      <div
        ref={railRef}
        role="tablist"
        onKeyDown={onKeyDown}
        aria-label="Agents"
        aria-orientation="vertical"
        className="flex min-h-0 w-full flex-1 flex-col items-center gap-1 overflow-x-hidden overflow-y-auto py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {agents.map((agent) => (
          <WithTooltip
            key={agent.id}
            side="left"
            label={[agent.name, agent.status.label, agent.chat ? "" : "Terminal only"].filter(Boolean).join(" · ")}
          >
            <button
              type="button"
              role="tab"
              data-agent-id={agent.id}
              tabIndex={agent.id === shownId ? 0 : -1}
              aria-selected={agent.id === shownId}
              aria-label={agent.name}
              onClick={() => onShow(agent.id)}
              className={cn(
                "relative flex size-8 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-hover focus-ring-inset",
                agent.id === shownId ? "bg-accent" : "opacity-70"
              )}
            >
              <AgentIcon agent={agent.id} className="size-4" />
              {agent.id === pickedId ? (
                <span
                  aria-hidden
                  className="absolute -left-1 top-1/2 h-4 w-0.5 -translate-y-1/2 rounded-full bg-primary"
                />
              ) : null}
              {agent.status.tone === "warn" ? (
                <span aria-hidden className="absolute bottom-1 right-1 size-1.5 rounded-full bg-status-waiting" />
              ) : null}
            </button>
          </WithTooltip>
        ))}
      </div>
      {onManage ? <ManageAgentsButton side="left" className="size-8" onManage={onManage} /> : null}
    </div>
  );
}
