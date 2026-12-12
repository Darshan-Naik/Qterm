import { memo, useMemo } from "react";
import type { ChatItem } from "./types";
import { ChatAnsweredQuestions } from "./ChatAnsweredQuestions";
import { ChatAssistantCard } from "./ChatAssistantCard";
import { ChatFormCard } from "./ChatFormCard";
import { ChatMermaidCard } from "./ChatMermaidCard";
import { ChatNextStepCard } from "./ChatNextStepCard";
import { ChatNotice } from "./ChatNotice";
import { ChatPermissionCard } from "./ChatPermissionCard";
import { ChatPlanCard } from "./ChatPlanCard";
import { ChatRecoveryCard } from "./ChatRecoveryCard";
import { ChatReportCard } from "./ChatReportCard";
import { ChatShellCard } from "./ChatShellCard";
import { ChatTaskItem } from "./ChatTaskItem";
import { ChatToolCard } from "./ChatToolCard";
import { ChatUserMessage } from "./ChatUserMessage";
import { ChatTimelineContext, useChatTimeline, type ChatTimelineActions } from "./chatTimelineContext";
import { isAnsweredQuestion } from "./timeline";
import { isPlanLikeItem } from "./planSteps";

/**
 * One entry of the chat timeline. Memoised on the item itself: while a reply
 * streams only the item being written changes identity, so the rest of a long
 * conversation isn't re-rendered (or its markdown re-parsed) per token.
 */
export const ChatItemView = memo(function ChatItemView({
  item,
  disabled,
  onRunShell,
  onPermission,
  onRecovery,
  onForm,
}: {
  item: ChatItem;
  /** Overrides for a view rendered outside a timeline (the bot overlay). */
  disabled?: boolean;
  onRunShell?: (command: string) => void | Promise<void>;
  onPermission?: (itemId: string, approved: boolean) => void;
  onRecovery?: (itemId: string, action: string) => void;
  onForm?: (itemId: string, approved: boolean) => void;
}) {
  const ctx = useChatTimeline();
  const overridden = disabled !== undefined || onRunShell !== undefined;
  const value = useMemo<ChatTimelineActions>(
    () =>
      overridden
        ? { ...ctx, disabled: disabled ?? ctx.disabled, onRunShell: onRunShell ?? ctx.onRunShell }
        : ctx,
    [ctx, overridden, disabled, onRunShell]
  );
  const body = renderItem(item, value, onPermission, onRecovery, onForm);
  return overridden ? (
    <ChatTimelineContext.Provider value={value}>{body}</ChatTimelineContext.Provider>
  ) : (
    body
  );
});

function renderItem(
  item: ChatItem,
  { disabled, canRetry, retryItemId, onFix, onRunShell }: ChatTimelineActions,
  onPermission?: (itemId: string, approved: boolean) => void,
  onRecovery?: (itemId: string, action: string) => void,
  onForm?: (itemId: string, approved: boolean) => void
) {
  switch (item.kind) {
    case "user":
      return <ChatUserMessage item={item} />;
    case "assistant":
    case "thinking":
      return <ChatAssistantCard item={item} />;
    case "task":
      return <ChatTaskItem item={item} />;
    case "report":
      return <ChatReportCard item={item} />;
    case "notice":
    case "error":
      return (
        <ChatNotice
          item={item}
          disabled={disabled}
          canRetry={canRetry && item.id === retryItemId}
          onFix={onFix}
        />
      );
    case "permission":
      return (
        <ChatPermissionCard
          item={item}
          disabled={disabled}
          onRespond={onPermission ? (approved) => onPermission(item.id, approved) : undefined}
        />
      );
    case "shell":
      return <ChatShellCard item={item} disabled={disabled} onRun={onRunShell} />;
    case "mermaid":
      return <ChatMermaidCard item={item} />;
    case "recovery":
      return (
        <ChatRecoveryCard
          item={item}
          disabled={disabled}
          onAction={onRecovery ? (action) => onRecovery(item.id, action) : undefined}
        />
      );
    case "form":
      return (
        <ChatFormCard
          item={item}
          disabled={disabled}
          onRespond={onForm ? (approved) => onForm(item.id, approved) : undefined}
        />
      );
    case "nextstep":
      return <ChatNextStepCard item={item} />;
  }
  if (isPlanLikeItem(item)) return <ChatPlanCard item={item} />;
  if (isAnsweredQuestion(item)) return <ChatAnsweredQuestions answers={item.answers!} />;
  if (item.kind === "tool") return <ChatToolCard item={item} />;
  return <div className="text-[12px] break-words text-muted-foreground">{item.text}</div>;
}
