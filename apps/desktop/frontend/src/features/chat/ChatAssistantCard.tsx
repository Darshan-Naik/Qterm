import { memo, useMemo, useState } from "react";
import { Check, ChevronRight, Copy } from "lucide-react";
import { Reveal } from "@/components/ui/reveal";
import { ExtensionChatBlock } from "@/features/extensions";
import { ChatOrb } from "@/features/orb";
import { cn } from "@/lib/utils";
import { ChatChartCard } from "./ChatChartCard";
import { ChatMarkdown } from "./ChatMarkdown";
import { ChatMermaidCard } from "./ChatMermaidCard";
import { ChatShellCard } from "./ChatShellCard";
import { useChatTimeline } from "./chatTimelineContext";
import { parseAssistantBlocks } from "./parseAssistantBlocks";
import type { ChatItem } from "./types";

/** A reply or a thought. Memoised on the item: a streaming reply re-parses only itself. */
export const ChatAssistantCard = memo(function ChatAssistantCard({ item }: { item: ChatItem }) {
  const { disabled, onRunShell, extensionBlocks } = useChatTimeline();
  const thinking = item.kind === "thinking";
  const streaming = !!item.streaming || item.status === "running";
  const [thoughtOpen, setThoughtOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const extensionByLang = useMemo(
    () => new Map(extensionBlocks.map((b) => [b.language.toLowerCase(), b])),
    [extensionBlocks]
  );
  const extensionLangs = useMemo(() => new Set(extensionByLang.keys()), [extensionByLang]);
  const blocks = useMemo(
    () => (thinking ? null : parseAssistantBlocks(item.text || "", extensionLangs)),
    [thinking, item.text, extensionLangs]
  );

  if (thinking) {
    const show = thoughtOpen;
    return (
      <div className="py-0.5 text-[12.5px] text-muted-foreground">
        <button
          type="button"
          aria-expanded={show}
          className="flex items-center gap-1.5 text-[12px] text-muted-foreground transition-colors hover:text-foreground"
          onClick={() => setThoughtOpen((v) => !v)}
        >
          {streaming ? (
            <ChatOrb size={14} className="shrink-0" />
          ) : (
            <ChevronRight
              className={cn("size-3.5 shrink-0 transition-transform", show && "rotate-90")}
            />
          )}
          <span>{streaming ? "Thinking..." : "Thought"}</span>
          {streaming ? (
            <ChevronRight
              className={cn("size-3 shrink-0 transition-transform", show && "rotate-90")}
            />
          ) : null}
        </button>
        <Reveal open={show && !!item.text} className="pt-1">
          <p className="whitespace-pre-wrap break-words border-l border-border/60 pl-3 text-[12.5px] italic leading-relaxed text-muted-foreground/85">
            {item.text}
          </p>
        </Reveal>
      </div>
    );
  }

  const copyReply = () => {
    if (!item.text) return;
    void navigator.clipboard?.writeText(item.text).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    });
  };

  return (
    <div
      className="group/reply relative max-w-full space-y-2 bg-chat-assistant text-[13.5px] leading-relaxed text-foreground"
      data-chat-reply=""
    >
      {!streaming && item.text ? (
        <button
          type="button"
          title="Copy reply"
          aria-label="Copy reply"
          onClick={copyReply}
          className="absolute -left-6 top-0 flex size-6 items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground group-hover/reply:opacity-100 focus-visible:opacity-100"
        >
          {copied ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
        </button>
      ) : null}

      {!blocks || blocks.length === 0 ? (
        <ChatMarkdown source={item.text || ""} />
      ) : (
        blocks.map((block, i) => {
          if (block.type === "shell") {
            return (
              <ChatShellCard
                key={`shell-${i}`}
                item={{
                  kind: "shell",
                  id: `${item.id}-shell-${i}`,
                  name: "Shell",
                  language: block.language,
                  code: block.code,
                  status: "pending",
                }}
                disabled={disabled}
                onRun={onRunShell}
              />
            );
          }
          if (block.type === "mermaid") {
            return (
              <ChatMermaidCard
                key={`mermaid-${i}`}
                item={{
                  kind: "mermaid",
                  id: `${item.id}-mermaid-${i}`,
                  name: "Diagram",
                  code: block.code,
                }}
              />
            );
          }
          if (block.type === "extension") {
            const ext = extensionByLang.get(block.language);
            if (ext) {
              return (
                <ExtensionChatBlock
                  key={`ext-${i}`}
                  extensionId={ext.extensionId}
                  language={block.language}
                  entry={ext.entry}
                  height={ext.height}
                  code={block.code}
                />
              );
            }
            return <ChatMarkdown key={`ext-${i}`} source={"```" + block.language + "\n" + block.code + "\n```"} />;
          }
          if (block.type === "chart") {
            return <ChatChartCard key={`chart-${i}`} name="Chart" code={block.code} />;
          }
          return <ChatMarkdown key={`text-${i}`} source={block.text} />;
        })
      )}
      {streaming ? (
        <span className="mt-1 inline-block size-1.5 animate-pulse rounded-full bg-foreground/50" aria-hidden />
      ) : null}
    </div>
  );
});
