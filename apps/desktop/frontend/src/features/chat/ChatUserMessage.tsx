import { memo, useState } from "react";
import { Check, Copy, GitFork, RotateCcw } from "lucide-react";
import { ChatMessageAction } from "./ChatMessageAction";
import { useChatTimeline } from "./chatTimelineContext";
import type { ChatItem } from "./types";

function formatMs(ms: number) {
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

/** The user's message, with copy and, where the agent can, rewind and fork beside it on hover. */
export const ChatUserMessage = memo(function ChatUserMessage({ item }: { item: ChatItem }) {
  const { onRewind, onFork, branchBlocked, disabled } = useChatTimeline();
  const [copied, setCopied] = useState(false);
  const text = item.text || "";
  const branchable = !disabled && !!text.trim();

  return (
    <div className="group/user flex items-start justify-end gap-1 pt-2" data-chat-user={item.id}>
      <div className="mt-1.5 flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover/user:opacity-100">
        {text ? (
          <ChatMessageAction
            label={copied ? "Copied" : "Copy message"}
            icon={copied ? Check : Copy}
            onClick={() => {
              void navigator.clipboard?.writeText(text).then(() => {
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1400);
              });
            }}
          />
        ) : null}
        {branchable && onRewind ? (
          <ChatMessageAction
            label="Rewind to here"
            icon={RotateCcw}
            blocked={branchBlocked}
            onClick={() => onRewind(item)}
          />
        ) : null}
        {branchable && onFork ? (
          <ChatMessageAction
            label="Fork from here"
            icon={GitFork}
            blocked={branchBlocked}
            onClick={() => onFork(item)}
          />
        ) : null}
      </div>
      <div className="max-w-[85%] rounded-2xl rounded-br-none border border-border/60 bg-muted/50 px-4 py-2.5 text-[13.5px] leading-relaxed text-foreground">
        {item.imageCount ? (
          <p className="pb-1 text-[11.5px] text-muted-foreground">
            {item.imageCount === 1 ? "1 file attached" : `${item.imageCount} files attached`}
          </p>
        ) : null}
        <p className="whitespace-pre-wrap break-words">{text}</p>
        {item.durationMs ? (
          <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">{formatMs(item.durationMs)}</p>
        ) : null}
      </div>
    </div>
  );
});
