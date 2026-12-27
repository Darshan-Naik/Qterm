import { memo, useMemo, useState } from "react";
import { Check, Copy, GitFork, RotateCcw } from "lucide-react";
import { InvocationChip, readCommandMention, readMcpMention } from "@/features/prompt";
import { cn } from "@/lib/utils";
import { ChatExtensionActions } from "./ChatExtensionActions";
import { ChatMessageAction } from "./ChatMessageAction";
import { ChatSentImage } from "./ChatSentImage";
import { useChatTimeline } from "./chatTimelineContext";
import { tokenizeUserMessage } from "./markdownHelpers";
import type { ChatItem } from "./types";

/** The user's message, with copy and, where the agent can, rewind and fork beside it on hover. */
export const ChatUserMessage = memo(function ChatUserMessage({ item }: { item: ChatItem }) {
  const { onRewind, onFork, onOpenFile, branchBlocked, disabled, commands } = useChatTimeline();
  const [copied, setCopied] = useState(false);
  const text = item.text || "";
  const branchable = !disabled && !item.earlier && !!text.trim();

  const tokens = useMemo(() => tokenizeUserMessage(text), [text]);
  // So a sent command or skill can say what it does.
  const descriptions = useMemo(
    () => new Map(commands?.map((c) => [c.name.replace(/^\//, "").toLowerCase(), c.description])),
    [commands]
  );
  const thumbnails = item.thumbnails ?? [];
  const unshownCount = Math.max(0, (item.imageCount || 0) - thumbnails.length);

  return (
    <div className="group/user flex items-start justify-end gap-1 pt-4" data-chat-user={item.id} data-chat-message="user">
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
        <ChatExtensionActions role="user" itemId={item.id} text={text} />
      </div>
      {/* Steered into a running turn and not yet read: dashed, like a
          queued message, until the agent's next step takes it in. */}
      <div
        className={cn(
          "max-w-[85%] rounded-2xl rounded-br-none border border-border/60 bg-chat-user px-4 py-2.5 text-[13.5px] leading-relaxed text-chat-user-foreground",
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
          <p className="pb-1 text-[11.5px] text-muted-foreground">
            {unshownCount === 1 ? "1 file attached" : `${unshownCount} files attached`}
          </p>
        ) : null}
        <p className="whitespace-pre-wrap break-words">
          {tokens.map((tok, i) => {
            if (tok.kind === "text") return <span key={i}>{tok.value}</span>;
            if (tok.kind === "mcp") {
              const mention = readMcpMention(tok.value);
              return <InvocationChip key={i} kind="mcp" label={mention?.label ?? tok.value} inline />;
            }
            if (tok.kind === "command" || tok.kind === "skill") {
              const { name, skill } = readCommandMention(tok.value);
              const description = descriptions.get(name.toLowerCase());
              return (
                <InvocationChip key={i} kind={skill ? "skill" : tok.kind} label={name} description={description} inline />
              );
            }
            if (onOpenFile) {
              return (
                <button
                  key={i}
                  type="button"
                  title={`Open ${tok.path}`}
                  onClick={() => onOpenFile(tok.path)}
                  className="inline cursor-pointer rounded bg-accent/80 px-1 py-px font-mono text-[12.5px] text-foreground underline-offset-2 transition-colors hover:bg-accent hover:text-primary hover:underline"
                >
                  {tok.value}
                </button>
              );
            }
            return (
              <span
                key={i}
                className="rounded bg-accent/80 px-1 py-px font-mono text-[12.5px] text-foreground"
              >
                {tok.value}
              </span>
            );
          })}
        </p>
        {item.pending ? (
          <p className="pt-1 text-[11.5px] text-muted-foreground">Goes in after the current step</p>
        ) : null}
      </div>

    </div>
  );
});
