import type { ChatItem } from "./types";
import { ChatAssistantCard } from "./ChatAssistantCard";
import { ChatFormCard } from "./ChatFormCard";
import { ChatMermaidCard } from "./ChatMermaidCard";
import { ChatNextStepCard } from "./ChatNextStepCard";
import { ChatPermissionCard } from "./ChatPermissionCard";
import { ChatPlanCard } from "./ChatPlanCard";
import { ChatRecoveryCard } from "./ChatRecoveryCard";
import { ChatShellCard } from "./ChatShellCard";
import { ChatToolCard } from "./ChatToolCard";

export function ChatItemView({
  item,
  disabled,
  onPermission,
  onRecovery,
  onForm,
  onRunShell,
}: {
  item: ChatItem;
  disabled?: boolean;
  onPermission?: (itemId: string, approved: boolean) => void;
  onRecovery?: (itemId: string, action: string) => void;
  onForm?: (itemId: string, approved: boolean) => void;
  onRunShell?: (command: string) => void | Promise<void>;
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
    return <ChatAssistantCard item={item} disabled={disabled} onRunShell={onRunShell} />;
  }
  if (item.kind === "tool") {
    return <ChatToolCard item={item} disabled={disabled} onRunShell={onRunShell} />;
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
  if (item.kind === "shell") {
    return <ChatShellCard item={item} disabled={disabled} onRun={onRunShell} />;
  }
  if (item.kind === "mermaid") {
    return <ChatMermaidCard item={item} />;
  }
  if (item.kind === "recovery") {
    return (
      <ChatRecoveryCard
        item={item}
        disabled={disabled}
        onAction={onRecovery ? (action) => onRecovery(item.id, action) : undefined}
      />
    );
  }
  if (item.kind === "form") {
    return (
      <ChatFormCard
        item={item}
        disabled={disabled}
        onRespond={onForm ? (approved) => onForm(item.id, approved) : undefined}
      />
    );
  }
  if (item.kind === "nextstep") {
    return <ChatNextStepCard item={item} />;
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
