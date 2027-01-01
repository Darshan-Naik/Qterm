import { memo, useMemo, useState } from "react";
import { Check, Copy, GitFork, RotateCcw } from "lucide-react";
import { namesOf, PromptText } from "@/features/prompt";
import { cn } from "@/lib/utils";
import { ChatExtensionActions } from "./ChatExtensionActions";
import { ChatMessageAction } from "./ChatMessageAction";
import { ChatSentImage } from "./ChatSentImage";
import { useChatTimeline } from "./chatTimelineContext";
import type { ChatItem } from "./types";

/** The user's message, with copy and, where the agent can, rewind and fork beside it on hover. */
export const ChatUserMessage = memo(function ChatUserMessage({ item }: { item: ChatItem }) {
  const { cwd, onRewind, onFork, onOpenFile, branchBlocked, disabled, commands } = useChatTimeline();
  const [copied, setCopied] = useState(false);
  const text = item.text || "";
  const branchable = !disabled && !item.earlier && !!text.trim();

  // So a sent command or skill can say what it does.
  const names = useMemo(() => namesOf(commands ?? []), [commands]);
  const thumbnails = item.thumbnails ?? [];
  const unshownCount = Math.max(0, (item.imageCount || 0) - thumbnails.length);

  return (
    <div className="group/user flex items-start justify-end gap-1 pt-4 pointer-coarse:flex-col-reverse pointer-coarse:items-end pointer-coarse:gap-0" data-chat-user={item.id} data-chat-message="user">
      <div className="mt-1.5 pointer-coarse:mt-0 flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover/user:opacity-100 pointer-coarse:opacity-100">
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
        <ChatExtensionActions role="user" itemId={item.id} text={text} />
      </div>
      {/* Steered into a running turn and not yet read: dashed, like a
          queued message, until the agent's next step takes it in. */}
      <div
        className={cn(
          "max-w-[85%] rounded-2xl rounded-br-none border border-border/60 bg-chat-user px-4 py-2.5 text-read leading-relaxed text-chat-user-foreground",
          item.pending && "border-dashed"
        )}
      >
        {thumbnails.length > 0 ? (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {thumbnails.map((src, i) => (
              <ChatSentImage key={i} src={src} full={item.images?.[i] || undefined} n={i + 1} />
            ))}
          </div>
        ) : null}
        {unshownCount > 0 ? (
          <p className="pb-1 text-xs text-muted-foreground">
            {unshownCount === 1 ? "1 file attached" : `${unshownCount} files attached`}
          </p>
        ) : null}
        <p className="whitespace-pre-wrap break-words">
          <PromptText text={text} names={names} cwd={cwd} onOpenFile={onOpenFile} />
        </p>
        {item.pending ? (
          <p className="pt-1 text-xs text-muted-foreground">Goes in after the current step</p>
        ) : null}
      </div>

    </div>
  );
});
