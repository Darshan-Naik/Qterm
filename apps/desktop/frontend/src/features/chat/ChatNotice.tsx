import { memo } from "react";
import { AlertTriangle, ArrowRightLeft, Info, XCircle } from "lucide-react";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { getProvider } from "@/lib/providers";
import { cn } from "@/lib/utils";
import { ChatFixes } from "./ChatFixes";
import { ChatLimitSwitch } from "./ChatLimitSwitch";
import { noticeTone } from "./chatItemTone";
import type { ChatFix, ChatItem } from "./types";

const RETRY_ONLY: ChatFix[] = [{ kind: "retry" }];
const HANDOFF_TARGET_RE = /^Handed off to\s+([^·\n]+)/i;

function resolveSwitchAgent(item: ChatItem): string | null {
  const fromName = item.name?.trim();
  if (fromName) {
    const provider = getProvider(fromName);
    if (provider) return provider.id;
  }
  const match = HANDOFF_TARGET_RE.exec(item.text || "");
  if (match?.[1]) {
    const provider = getProvider(match[1].trim());
    if (provider) return provider.id;
  }
  return null;
}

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
  const tone = noticeTone(item);
  // A limit that hasn't reset yet can be waited out by the app; one that has
  // is just tried again.
  const waitOut = !!item.limit && !!canRetry && item.limit.resetsAt > Date.now();
  // An error with no fixes of its own can still be retried while it's the latest failure.
  const fixes = waitOut ? [] : item.fixes?.length ? item.fixes : tone === "error" ? RETRY_ONLY : [];

  if (tone === "info" && item.id.startsWith("switch-")) {
    const targetAgent = resolveSwitchAgent(item);
    return (
      <div className="my-2 flex items-center gap-3 text-[11.5px] text-muted-foreground">
        <div className="h-px flex-1 bg-border/60" />
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border/60 bg-muted/30 px-2.5 py-0.5 text-foreground/85">
          {targetAgent ? (
            <AgentIcon agent={targetAgent} className="size-3.5 shrink-0" />
          ) : (
            <ArrowRightLeft className="size-3 shrink-0 opacity-70" />
          )}
          <span>{item.text}</span>
        </span>
        <div className="h-px flex-1 bg-border/60" />
      </div>
    );
  }

  if (tone === "info") {
    return (
      <div className="flex items-start gap-1.5 py-0.5 text-[12px] text-muted-foreground">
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
        "flex items-start gap-2 rounded-lg border px-3 py-2 text-[12.5px]",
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
        {onFix && fixes.length ? (
          <ChatFixes fixes={fixes} onFix={onFix} canRetry={canRetry} disabled={disabled} className="pt-2" />
        ) : null}
        {waitOut ? <ChatLimitSwitch item={item} /> : null}
      </div>
    </div>
  );
});
