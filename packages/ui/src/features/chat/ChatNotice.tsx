import { memo } from "react";
import { AlertTriangle, Info, XCircle } from "lucide-react";
import { ContinueOnAccount } from "@/features/agent-accounts";
import { cn } from "@/lib/utils";
import { ChatDivider } from "./ChatDivider";
import { ChatFixes } from "./ChatFixes";
import { ChatLimitSwitch } from "./ChatLimitSwitch";
import { HandoffDivider } from "./HandoffDivider";
import { useChatTimeline } from "./chatTimelineContext";
import { noticeTone } from "./chatItemTone";
import type { ChatFix, ChatItem } from "./types";

const RETRY_ONLY: ChatFix[] = [{ kind: "retry" }];

/** A note from the app or the agent: info is quiet text, warnings and errors carry their fixes. */
export const ChatNotice = memo(function ChatNotice({
  item,
  disabled,
  canRetry,
  onFix,
}: {
  item: ChatItem;
  disabled?: boolean;
  canRetry?: boolean;
  onFix?: (fix: ChatFix) => Promise<boolean>;
}) {
  const { sessionId } = useChatTimeline();
  const tone = noticeTone(item);
  // A limit that hasn't reset yet can be waited out by the app, or tried again:
  // it may be gone already, with credits bought or the plan changed.
  const waitOut = !!item.limit && !!canRetry && item.limit.resetsAt > Date.now();
  // An error with no fixes of its own can still be retried while it's the latest failure.
  const fixes = waitOut ? RETRY_ONLY : item.fixes?.length ? item.fixes : tone === "error" ? RETRY_ONLY : [];

  if (item.handoff) return <HandoffDivider {...item.handoff} />;
  if (item.summarised) return <ChatDivider>{item.text}</ChatDivider>;

  if (tone === "info") {
    return (
      <div className="flex items-start gap-1.5 py-0.5 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-3 shrink-0 opacity-70" />
        <div className="min-w-0 flex-1">
          <p className="whitespace-pre-wrap break-words">{item.text}</p>
          {onFix && fixes.length ? (
            <ChatFixes fixes={fixes} onFix={onFix} canRetry={canRetry} disabled={disabled} className="pt-1.5" />
          ) : null}
        </div>
      </div>
    );
  }

  const Icon = tone === "error" ? XCircle : AlertTriangle;
  return (
    <div
      className={cn(
        "flex items-start gap-2 rounded-lg border px-3 py-2 text-sm",
        tone === "error"
          ? "border-status-error/40 bg-status-error/10"
          : "border-status-waiting/40 bg-status-waiting/10"
      )}
    >
      <Icon
        className={cn(
          "mt-0.5 size-3.5 shrink-0",
          tone === "error" ? "text-status-error" : "text-status-waiting"
        )}
      />
      <div className="min-w-0 flex-1">
        <p className="whitespace-pre-wrap break-words text-foreground/90">{item.text}</p>
        {waitOut || (onFix && fixes.length) ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 empty:hidden">
            {waitOut ? <ChatLimitSwitch item={item} /> : null}
            {item.limit && canRetry ? (
              <ContinueOnAccount
                sessionId={sessionId}
                disabled={disabled}
                className="rounded-md border border-border/70 px-2 py-1 text-xs text-foreground enabled:hover:bg-hover"
              />
            ) : null}
            {onFix ? <ChatFixes fixes={fixes} onFix={onFix} canRetry={canRetry} disabled={disabled} /> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
});
