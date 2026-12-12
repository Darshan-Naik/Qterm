import { memo, useState } from "react";
import { CalendarClock, Check, ChevronRight, Copy, MessagesSquare, Network, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ChatItem } from "./types";
import {
  parseBotFollowMessage,
  parseBotJobMessage,
  parseBotPeerMessage,
  parseBotSessionMessage,
  parseScheduledPrompt,
  parseTeamMessage,
  type BotJobMessage,
} from "./botMessages";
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
    const raw = item.text || "";
    const scheduled = parseScheduledPrompt(raw);
    if (scheduled) {
      return (
        <FramedNotice
          icon={<CalendarClock className="size-3.5 shrink-0" />}
          label={
            <>
              Scheduled run · <span className="font-medium text-foreground/85">{scheduled.name}</span>
            </>
          }
          toggleLabel="prompt"
          body={scheduled.prompt}
        />
      );
    }
    const report = parseBotJobMessage(raw);
    if (report) {
      return <WorkerReportNotice report={report} />;
    }
    const peer = parseBotPeerMessage(raw);
    if (peer) {
      return (
        <FramedNotice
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
        <FramedNotice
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
        <FramedNotice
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
    const teamMsg = parseTeamMessage(raw);
    if (teamMsg) {
      return (
        <FramedNotice
          icon={<Network className="size-3.5 shrink-0" />}
          label={
            <>
              Team {teamMsg.kind} ·{" "}
              <span className="font-medium text-foreground/85">{teamMsg.from}</span>
            </>
          }
          toggleLabel="message"
          body={teamMsg.body}
        />
      );
    }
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

const WORKER_STATUS_STYLE: Record<
  BotJobMessage["what"],
  { text: string; toneClass?: string }
> = {
  done: { text: "done", toneClass: "text-emerald-500" },
  failed: { text: "failed", toneClass: "text-destructive" },
  "needs input": { text: "needs input", toneClass: "text-amber-500" },
  "cancelled by the user": { text: "cancelled" },
  "taken over by the user": { text: "taken over" },
};

function WorkerReportNotice({ report }: { report: BotJobMessage }) {
  const word = WORKER_STATUS_STYLE[report.what];
  return (
    <FramedNotice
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

function FramedNotice({
  icon,
  label,
  toggleLabel,
  body,
}: {
  icon: React.ReactNode;
  label: React.ReactNode;
  toggleLabel: string;
  body: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col gap-1.5 pt-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex items-center gap-2 text-left text-[11.5px] text-muted-foreground transition-colors hover:text-foreground"
      >
        {icon}
        <span className="min-w-0 truncate">{label}</span>
        <span className="h-px min-w-4 flex-1 bg-border/60" aria-hidden />
        <span className="flex shrink-0 items-center gap-0.5">
          {toggleLabel}
          <ChevronRight className={cn("size-3 transition-transform", open && "rotate-90")} />
        </span>
      </button>
      {open ? (
        <div className="whitespace-pre-wrap break-words rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-[12px] leading-relaxed text-foreground/85">
          {body}
        </div>
      ) : null}
    </div>
  );
}

function formatMs(ms: number) {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}
