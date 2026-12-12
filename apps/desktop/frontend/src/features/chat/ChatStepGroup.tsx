import { useState } from "react";
import { ChevronRight, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ChatAssistantCard } from "./ChatAssistantCard";
import { ChatToolCard } from "./ChatToolCard";
import type { ChatItem } from "./types";

function summarizeSteps(items: ChatItem[]): string {
  const toolCounts = new Map<string, number>();
  let thoughtCount = 0;
  for (const item of items) {
    if (item.kind === "thinking") {
      thoughtCount += 1;
      continue;
    }
    const label = (item.name || "Tool").trim();
    toolCounts.set(label, (toolCounts.get(label) || 0) + 1);
  }
  const parts: string[] = [];
  for (const [name, count] of toolCounts) {
    parts.push(count > 1 ? `${name} ×${count}` : name);
    if (parts.length >= 3) break;
  }
  if (parts.length === 0 && thoughtCount > 0) {
    return thoughtCount === 1 ? "Thought" : `${thoughtCount} thoughts`;
  }
  const totalTools = [...toolCounts.values()].reduce((a, b) => a + b, 0);
  const head = `${totalTools} step${totalTools === 1 ? "" : "s"}`;
  return parts.length > 0 ? `${head} · ${parts.join(", ")}` : head;
}

/** Groups consecutive tool + thinking items behind a clean collapsible disclosure. */
export function ChatStepGroup({
  items,
  live,
  disabled,
  onRunShell,
}: {
  items: ChatItem[];
  live: boolean;
  disabled?: boolean;
  onRunShell?: (command: string) => void | Promise<void>;
}) {
  const hasError = items.some((i) => i.status === "error");
  const isRunning = live || items.some((i) => i.streaming || i.status === "running");
  const [userExpanded, setUserExpanded] = useState<boolean | null>(null);
  const expanded = userExpanded ?? (isRunning || hasError);
  const [showAllLive, setShowAllLive] = useState(false);

  const visibleItems =
    isRunning && !showAllLive && items.length > 4 ? items.slice(-4) : items;
  const hiddenCount = items.length - visibleItems.length;

  return (
    <div className="my-1">
      <button
        type="button"
        onClick={() => setUserExpanded(!expanded)}
        className="flex items-center gap-1.5 rounded-md py-1 text-[12px] text-muted-foreground transition-colors hover:text-foreground"
      >
        {isRunning ? (
          <Loader2 className="size-3.5 shrink-0 animate-spin text-status-running" />
        ) : (
          <ChevronRight
            className={cn("size-3.5 shrink-0 transition-transform", expanded && "rotate-90")}
          />
        )}
        <span className={cn(hasError && "text-destructive")}>{summarizeSteps(items)}</span>
      </button>

      {expanded ? (
        <div className="ml-1.5 mt-0.5 space-y-0.5 border-l border-border/60 pl-3">
          {hiddenCount > 0 ? (
            <button
              type="button"
              onClick={() => setShowAllLive(true)}
              className="py-0.5 text-[11.5px] text-muted-foreground hover:text-foreground"
            >
              Show {hiddenCount} earlier step{hiddenCount === 1 ? "" : "s"}
            </button>
          ) : null}
          {visibleItems.map((item) =>
            item.kind === "thinking" ? (
              <ChatAssistantCard
                key={item.id}
                item={item}
                disabled={disabled}
                onRunShell={onRunShell}
              />
            ) : (
              <ChatToolCard
                key={item.id}
                item={item}
                disabled={disabled}
                onRunShell={onRunShell}
              />
            )
          )}
        </div>
      ) : null}
    </div>
  );
}
