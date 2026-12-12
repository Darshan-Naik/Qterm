import { memo } from "react";
import { AlertTriangle, Info, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { ChatFixes } from "./ChatFixes";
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
  const tone = noticeTone(item);
  // An error with no fixes of its own can still be retried while it's the latest failure.
  const fixes = item.fixes?.length ? item.fixes : tone === "error" ? RETRY_ONLY : [];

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
      </div>
    </div>
  );
});
