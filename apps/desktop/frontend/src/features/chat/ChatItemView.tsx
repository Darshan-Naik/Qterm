import { memo, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { isErrorNotice } from "./chatItemTone";
import { isPlanLikeItem } from "./planSteps";

export const ChatItemView = memo(function ChatItemView({
  item,
  disabled,
  onPermission,
  onRecovery,
  onForm,
  onRunShell,
  onRetry,
}: {
  item: ChatItem;
  disabled?: boolean;
  onPermission?: (itemId: string, approved: boolean) => void;
  onRecovery?: (itemId: string, action: string) => void;
  onForm?: (itemId: string, approved: boolean) => void;
  onRunShell?: (command: string) => void | Promise<void>;
  onRetry?: () => void;
}) {
  const [copied, setCopied] = useState(false);

  if (item.kind === "user") {
    return (
      <div className="group/user flex items-start justify-end gap-1.5 pt-2">
        {item.text ? (
          <button
            type="button"
            title="Copy message"
            aria-label="Copy message"
            onClick={() => {
              void navigator.clipboard?.writeText(item.text || "").then(() => {
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1400);
              });
            }}
            className="mt-1.5 flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-muted/70 hover:text-foreground group-hover/user:opacity-100 focus-visible:opacity-100"
          >
            {copied ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
          </button>
        ) : null}
        <div className="max-w-[85%] rounded-2xl rounded-br-none border border-border/60 bg-muted/50 px-4 py-2.5 text-[13.5px] leading-relaxed text-foreground">
          <p className="whitespace-pre-wrap break-words">{item.text}</p>
          {item.durationMs ? (
            <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">{formatMs(item.durationMs)}</p>
          ) : null}
        </div>
      </div>
    );
  }
  if (item.kind === "assistant" || item.kind === "thinking") {
    return <ChatAssistantCard item={item} disabled={disabled} onRunShell={onRunShell} />;
  }
  if (isPlanLikeItem(item)) {
    return <ChatPlanCard item={item} />;
  }
  if (item.kind === "tool") {
    return <ChatToolCard item={item} disabled={disabled} onRunShell={onRunShell} />;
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
  if (item.kind === "error" || isErrorNotice(item)) {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[12.5px] text-destructive">
        <p className="min-w-0 flex-1 whitespace-pre-wrap break-words">{item.text}</p>
        {onRetry && !disabled ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-6 shrink-0 px-2 text-[11.5px]"
            onClick={onRetry}
          >
            Retry
          </Button>
        ) : null}
      </div>
    );
  }
  return <div className="text-[12px] break-words text-muted-foreground">{item.text}</div>;
});

function formatMs(ms: number) {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}
