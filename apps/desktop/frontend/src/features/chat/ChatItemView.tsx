import type { ChatItem } from "./types";
import { ChatAssistantCard } from "./ChatAssistantCard";
import { ChatPermissionCard } from "./ChatPermissionCard";
import { ChatPlanCard } from "./ChatPlanCard";
import { ChatToolCard } from "./ChatToolCard";

export function ChatItemView({
  item,
  disabled,
  onPermission,
}: {
  item: ChatItem;
  disabled?: boolean;
  onPermission?: (itemId: string, approved: boolean) => void;
}) {
  if (item.kind === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl bg-primary/15 px-3.5 py-2 text-[13px] leading-relaxed text-foreground">
          <p className="whitespace-pre-wrap break-words">{item.text}</p>
          {item.durationMs ? (
            <p className="mt-1 text-[11px] text-muted-foreground">{formatMs(item.durationMs)}</p>
          ) : null}
        </div>
      </div>
    );
  }
  if (item.kind === "assistant" || item.kind === "thinking") {
    return <ChatAssistantCard item={item} />;
  }
  if (item.kind === "tool") {
    return <ChatToolCard item={item} />;
  }
  if (item.kind === "plan") {
    return <ChatPlanCard item={item} />;
  }
  if (item.kind === "permission") {
    return (
      <ChatPermissionCard
        item={item}
        disabled={disabled}
        onRespond={onPermission ? (approved) => onPermission(item.id, approved) : undefined}
      />
    );
  }
  if (item.kind === "error") {
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[12.5px] text-destructive">
        {item.text}
      </div>
    );
  }
  return <div className="text-[12px] text-muted-foreground">{item.text}</div>;
}

function formatMs(ms: number) {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}
