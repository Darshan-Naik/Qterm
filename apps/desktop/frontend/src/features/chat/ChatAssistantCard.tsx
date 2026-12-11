import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ChatChartCard } from "./ChatChartCard";
import { ChatMermaidCard } from "./ChatMermaidCard";
import { ChatShellCard } from "./ChatShellCard";
import { parseAssistantBlocks } from "./parseAssistantBlocks";
import type { ChatItem } from "./types";

export function ChatAssistantCard({
  item,
  disabled,
  onRunShell,
}: {
  item: ChatItem;
  disabled?: boolean;
  onRunShell?: (command: string) => void | Promise<void>;
}) {
  const thinking = item.kind === "thinking";
  const streaming = !!item.streaming || item.status === "running";
  const blocks = thinking ? null : parseAssistantBlocks(item.text || "");

  return (
    <div className={cn("max-w-[92%] space-y-2 text-[13px] leading-relaxed text-foreground", thinking && "opacity-90")}>
      {thinking ? (
        <div className="mb-1 flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-muted-foreground">
          {streaming ? <Loader2 className="size-3 animate-spin" /> : null}
          <span>{streaming ? "Thinking" : "Thought"}</span>
        </div>
      ) : null}
      {thinking || !blocks || blocks.length === 0 ? (
        <p className="whitespace-pre-wrap break-words text-foreground/90">{item.text}</p>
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
          if (block.type === "chart") {
            return <ChatChartCard key={`chart-${i}`} name="Chart" code={block.code} />;
          }
          return (
            <p key={`text-${i}`} className="whitespace-pre-wrap break-words text-foreground/90">
              {block.text}
            </p>
          );
        })
      )}
      {streaming && !thinking ? (
        <span className="mt-1 inline-block size-1.5 animate-pulse rounded-full bg-foreground/50" aria-hidden />
      ) : null}
    </div>
  );
}
