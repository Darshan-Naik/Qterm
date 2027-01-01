import { ArrowRight } from "lucide-react";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { ChatDivider } from "./ChatDivider";

type HandoffDividerProps = {
  agentId: string;
  agentName: string;
  model?: string;
  fromId?: string;
  fromName?: string;
  fromModel?: string;
  /** Picked, and only handed over with the next message. */
  pending?: boolean;
  /** Opens what it will be told, while that can still be changed. */
  onEdit?: () => void;
};

export function HandoffDivider({
  agentId,
  agentName,
  model,
  fromId,
  fromName,
  fromModel,
  pending = false,
  onEdit,
}: HandoffDividerProps) {
  return (
    <ChatDivider pending={pending}>
      {fromName ? (
        <>
          <span className="shrink-0 text-muted-foreground">
            {pending ? "Next message:" : "Handed off"}
          </span>
          <span className="inline-flex min-w-0 items-center gap-1 truncate">
            {fromId ? <AgentIcon agent={fromId} className="size-3.5 shrink-0" /> : null}
            <span className="truncate font-medium text-foreground/85">{fromName}</span>
            {fromModel ? <span className="truncate text-muted-foreground">· {fromModel}</span> : null}
          </span>
          <ArrowRight className="size-3 shrink-0 text-muted-foreground/70" />
          <span className="inline-flex min-w-0 items-center gap-1 truncate">
            <AgentIcon agent={agentId} className="size-3.5 shrink-0" />
            <span className="truncate font-medium text-foreground">{agentName}</span>
            {model ? <span className="truncate text-muted-foreground">· {model}</span> : null}
          </span>
        </>
      ) : (
        <>
          <AgentIcon agent={agentId} className="size-3.5 shrink-0" />
          <span className="truncate">
            {pending ? "Next message hands off to " : "Handed off to "}
            <span className="font-medium text-foreground">{agentName}</span>
            {model ? <span className="text-muted-foreground"> · {model}</span> : null}
          </span>
        </>
      )}
      {onEdit ? (
        <button
          type="button"
          onClick={onEdit}
          title="What it will be told"
          className="-mr-1 shrink-0 cursor-pointer rounded px-1 text-muted-foreground transition-colors hover:text-foreground focus-ring"
        >
          Edit
        </button>
      ) : null}
    </ChatDivider>
  );
}
