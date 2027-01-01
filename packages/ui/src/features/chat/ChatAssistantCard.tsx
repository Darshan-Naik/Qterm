import { memo, useState } from "react";
import { Check, ChevronRight, Copy } from "lucide-react";
import { Reveal } from "@/components/ui/reveal";
import { BotWarning } from "@/features/bots/BotWarning";
import { ChatOrb } from "@/features/orb";
import { cn } from "@/lib/utils";
import { splitBotReply } from "./botMessages";
import { ChatExtensionActions } from "./ChatExtensionActions";
import { ChatMarkdown } from "./ChatMarkdown";
import { ChatMessageAction } from "./ChatMessageAction";
import type { ChatItem } from "./types";
import { useKeptOpen } from "./useKeptOpen";

/** A reply or a thought. Memoised on the item: a streaming reply re-parses only itself. */
export const ChatAssistantCard = memo(function ChatAssistantCard({
  item,
  botReply,
  warned,
}: {
  item: ChatItem;
  /** In a bot's conversation: an opening connection warning is shown apart from the reply. */
  botReply?: boolean;
  /** The reply opens with the same warning as the one before it. */
  warned?: boolean;
}) {
  const thinking = item.kind === "thinking";
  const streaming = !!item.streaming || item.status === "running";
  const [thoughtOpen, setThoughtOpen] = useKeptOpen(item.id);
  const [copied, setCopied] = useState(false);

  if (thinking) {
    const show = thoughtOpen;
    return (
      <div className="py-0.5 text-sm text-muted-foreground">
        <button
          type="button"
          aria-expanded={show}
          className="focus-ring rounded-sm flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
          onClick={() => setThoughtOpen((v) => !v)}
        >
          {streaming ? (
            <ChatOrb size={14} className="shrink-0" />
          ) : (
            <ChevronRight
              className={cn("size-3.5 shrink-0 transition-transform", show && "rotate-90")}
            />
          )}
          <span>{streaming ? "Thinking…" : "Thought"}</span>
          {streaming ? (
            <ChevronRight
              className={cn("size-3 shrink-0 transition-transform", show && "rotate-90")}
            />
          ) : null}
        </button>
        <Reveal open={show && !!item.text} className="pt-1">
          <p className="whitespace-pre-wrap break-words border-l border-border/60 pl-3 text-sm italic leading-relaxed text-muted-foreground/85">
            {item.text}
          </p>
        </Reveal>
      </div>
    );
  }

  const said = botReply ? splitBotReply(item.text || "") : { warning: null, body: item.text || "" };
  const copySource = said.body || item.text || "";

  const copyReply = () => {
    if (!copySource) return;
    void navigator.clipboard?.writeText(copySource).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    });
  };

  return (
    <div
      className="group/reply relative max-w-full space-y-2 pointer-coarse:flex pointer-coarse:flex-col bg-chat-assistant text-read leading-relaxed text-foreground"
      data-item-id={item.id}
      data-chat-reply=""
      data-chat-message="assistant"
    >
      {/* In the margin; a narrow chat has none, so there they lie over the corner. Under a finger they are always there, below. */}
      {!streaming && copySource ? (
        <div className="absolute -left-6 top-0 z-10 !mt-0 flex flex-col rounded-md opacity-0 transition-opacity focus-within:opacity-100 group-hover/reply:opacity-100 @max-md/chat-panel:left-auto @max-md/chat-panel:right-0 @max-md/chat-panel:bg-chat pointer-coarse:static pointer-coarse:order-last pointer-coarse:-ml-3 pointer-coarse:flex-row pointer-coarse:opacity-100">
          <ChatMessageAction label={copied ? "Copied" : "Copy reply"} icon={copied ? Check : Copy} onClick={copyReply} />
          <ChatExtensionActions role="assistant" itemId={item.id} text={copySource} />
        </div>
      ) : null}

      {said.warning && !warned ? <BotWarning text={said.warning} /> : null}
      {said.body || streaming ? (
        <div
          className={cn(
            // In a bot's chat both sides speak in bubbles.
            botReply && "w-fit max-w-[85%] rounded-2xl rounded-bl-none border border-border/60 bg-muted/30 px-4 py-2.5"
          )}
        >
          {said.body ? <ChatMarkdown source={said.body} cardsFor={item.id} /> : null}
          {streaming ? (
            <span className="mt-1 inline-block size-1.5 animate-pulse rounded-full bg-foreground/50" aria-hidden />
          ) : null}
        </div>
      ) : null}
    </div>
  );
});
