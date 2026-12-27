import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { ChatDivider } from "./ChatDivider";

type HandoffDividerProps = {
  agentId: string;
  agentName: string;
  model?: string;
  /** Picked, and only handed over with the next message. */
  pending?: boolean;
  /** Opens what it will be told, while that can still be changed. */
  onEdit?: () => void;
};

export function HandoffDivider({ agentId, agentName, model, pending = false, onEdit }: HandoffDividerProps) {
  return (
    <ChatDivider pending={pending}>
      <AgentIcon agent={agentId} className="size-3.5 shrink-0" />
      <span>
        {pending ? "Next message hands off to " : "Handed off to "}
        <span className="font-medium text-foreground">{agentName}</span>
        {model ? <span className="text-muted-foreground"> · {model}</span> : null}
      </span>
      {onEdit ? (
        <button
          type="button"
          onClick={onEdit}
          title="What it will be told"
          className="-mr-1 cursor-pointer rounded px-1 text-muted-foreground transition-colors hover:text-foreground"
        >
          Edit
        </button>
      ) : null}
    </ChatDivider>
  );
}
