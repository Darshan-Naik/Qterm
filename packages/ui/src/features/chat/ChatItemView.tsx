import { memo, useMemo, type ReactNode } from "react";
import { Bot, CalendarClock, MessagesSquare, Network, Wrench } from "lucide-react";
import type { ChatItem } from "./types";
import {
  parseBotFollowMessage,
  parseBotJobMessage,
  parseBotPeerMessage,
  parseBotSessionMessage,
  parseScheduledPrompt,
  parseOrchestratorMessage,
  type BotJobMessage,
} from "./botMessages";
import { ChatAnsweredQuestions } from "./ChatAnsweredQuestions";
import { ChatAssistantCard } from "./ChatAssistantCard";
import { ChatFormCard } from "./ChatFormCard";
import { ChatFramedNotice } from "./ChatFramedNotice";
import { ChatMermaidCard } from "./ChatMermaidCard";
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
import { ChatTaskReport, StartedSessionCard, parseTaskMessage, parseTaskReport, startsSession } from "./delegation";

/**
 * One entry of the chat timeline. Memoised on the item itself: while a reply
 * streams only the item being written changes identity, so the rest of a long
 * conversation isn't re-rendered (or its markdown re-parsed) per token.
 */
export const ChatItemView = memo(function ChatItemView({
  item,
  botReply,
  warned,
  disabled,
  onRunShell,
  onPermission,
  onRecovery,
  onForm,
}: {
  item: ChatItem;
  botReply?: boolean;
  warned?: boolean;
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
  const body = renderItem(item, value, botReply, warned, onPermission, onRecovery, onForm);
  return overridden ? (
    <ChatTimelineContext.Provider value={value}>{body}</ChatTimelineContext.Provider>
  ) : (
    body
  );
});

function renderFramedUserItem(item: ChatItem): ReactNode | null {
  const raw = item.text || "";
  const scheduled = parseScheduledPrompt(raw);
  if (scheduled) {
    return (
      <ChatFramedNotice
        id={item.id}
        icon={<CalendarClock className="size-3.5 shrink-0" />}
        label={
          <>
            Scheduled run · <span className="font-medium text-foreground/85">{scheduled.name}</span>
          </>
        }
        toggleLabel="prompt"
        body={scheduled.prompt}
        markdown={false}
      />
    );
  }
  const task = parseTaskMessage(raw);
  if (task) {
    // It is what this whole conversation is about, so it is open.
    return (
      <ChatFramedNotice
        id={item.id}
        icon={<Bot className="size-3.5 shrink-0" />}
        label={
          <>
            Task from <span className="font-medium text-foreground/85">{task.fromName}</span>
          </>
        }
        toggleLabel="task"
        body={task.body}
        defaultOpen
      />
    );
  }
  const result = parseTaskReport(raw);
  if (result) return <ChatTaskReport id={item.id} report={result} />;
  const report = parseBotJobMessage(raw);
  if (report) {
    return <WorkerReportNotice id={item.id} report={report} />;
  }
  const peer = parseBotPeerMessage(raw);
  if (peer) {
    return (
      <ChatFramedNotice
        id={item.id}
        icon={<MessagesSquare className="size-3.5 shrink-0" />}
        label={
          <>
            From bot · <span className="font-medium text-foreground/85">{peer.fromName}</span>
          </>
        }
        toggleLabel="message"
        body={peer.body}
      />
    );
  }
  const asked = parseBotSessionMessage(raw);
  if (asked) {
    return (
      <ChatFramedNotice
        id={item.id}
        icon={<MessagesSquare className="size-3.5 shrink-0" />}
        label={
          <>
            From session · <span className="font-medium text-foreground/85">{asked.fromName}</span>
          </>
        }
        toggleLabel="message"
        body={asked.body}
      />
    );
  }
  const followed = parseBotFollowMessage(raw);
  if (followed) {
    return (
      <ChatFramedNotice
        id={item.id}
        icon={<MessagesSquare className="size-3.5 shrink-0" />}
        label={
          <>
            Session ·{" "}
            <span className="font-medium text-foreground/85">
              {followed.name} · {followed.what}
            </span>
          </>
        }
        toggleLabel="update"
        body={followed.body}
      />
    );
  }
  const orchestratorMsg = parseOrchestratorMessage(raw);
  if (orchestratorMsg) {
    return (
      <ChatFramedNotice
        id={item.id}
        icon={<Network className="size-3.5 shrink-0" />}
        label={
          <>
            Team {orchestratorMsg.kind} ·{" "}
            <span className="font-medium text-foreground/85">{orchestratorMsg.from}</span>
          </>
        }
        toggleLabel="message"
        body={orchestratorMsg.body}
      />
    );
  }
  return null;
}

function renderItem(
  item: ChatItem,
  { disabled, canRetry, retryItemId, onFix, onOpenStarted }: ChatTimelineActions,
  botReply?: boolean,
  warned?: boolean,
  onPermission?: (itemId: string, approved: boolean) => void,
  onRecovery?: (itemId: string, action: string) => void,
  onForm?: (itemId: string, approved: boolean) => void
) {
  switch (item.kind) {
    case "user":
      return renderFramedUserItem(item) ?? <ChatUserMessage item={item} />;
    case "assistant":
    case "thinking":
      return <ChatAssistantCard item={item} botReply={botReply} warned={warned} />;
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
      return <ChatShellCard item={item} disabled={disabled} />;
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
    // Offered under the conversation while it is the one to answer (see useNextStep).
    case "nextstep":
      return null;
  }
  if (isPlanLikeItem(item)) return <ChatPlanCard item={item} />;
  if (isAnsweredQuestion(item)) return <ChatAnsweredQuestions answers={item.answers!} />;
  if (onOpenStarted && startsSession(item)) return <StartedSessionCard item={item} onOpen={onOpenStarted} />;
  if (item.kind === "tool") return <ChatToolCard item={item} />;
  return <div className="text-xs break-words text-muted-foreground">{item.text}</div>;
}

const WORKER_STATUS_STYLE: Record<
  BotJobMessage["what"],
  { text: string; toneClass?: string }
> = {
  done: { text: "done", toneClass: "text-status-success" },
  failed: { text: "failed", toneClass: "text-destructive" },
  "needs input": { text: "needs input", toneClass: "text-status-waiting" },
  "cancelled by the user": { text: "cancelled" },
  "taken over by the user": { text: "taken over" },
};

function WorkerReportNotice({ id, report }: { id: string; report: BotJobMessage }) {
  const word = WORKER_STATUS_STYLE[report.what];
  return (
    <ChatFramedNotice
      id={id}
      icon={<Wrench className="size-3.5 shrink-0" />}
      label={
        <>
          Job <span className={word.toneClass}>{word.text}</span> ·{" "}
          <span className="font-medium text-foreground/85">{report.title}</span>
          {report.projectName && report.projectName !== "no project" ? (
            <span className="opacity-70"> · {report.projectName}</span>
          ) : null}
        </>
      }
      toggleLabel="report"
      body={report.body}
    />
  );
}
