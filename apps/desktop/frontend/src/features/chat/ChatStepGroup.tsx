import { memo, useMemo, useState } from "react";
import { ChevronRight, Loader2 } from "lucide-react";
import { Reveal } from "@/components/ui/reveal";
import { cn } from "@/lib/utils";
import { ChatAssistantCard } from "./ChatAssistantCard";
import { ChatFixes } from "./ChatFixes";
import { ChatToolCard } from "./ChatToolCard";
import { useChatTimeline } from "./chatTimelineContext";
import { fixesIn, summarizeSteps } from "./stepSummary";
import type { ChatItem } from "./types";

const REVEAL_MAX_STEPS = 40;

/** Groups consecutive tool + thinking items behind a clean collapsible disclosure. */
export const ChatStepGroup = memo(function ChatStepGroup({
  items,
  live,
  sub,
}: {
  items: ChatItem[];
  live: boolean;
  /** Steps of sub-agents started in this run, by the delegating call's id. */
  sub?: ReadonlyMap<string, ChatItem[]>;
}) {
  const { disabled, onFix } = useChatTimeline();
  const hasError = items.some((i) => i.status === "error");
  const isRunning = live || items.some((i) => i.streaming || i.status === "running");
  const [userExpanded, setUserExpanded] = useState<boolean | null>(null);
  const expanded = userExpanded ?? (isRunning || hasError);
  const [showAllLive, setShowAllLive] = useState(false);
  const summary = useMemo(() => summarizeSteps(items), [items]);
  // Closed, the group still offers the way out of a step that failed.
  const hiddenFixes = useMemo(() => (expanded ? [] : fixesIn(items)), [expanded, items]);

  const visibleItems = isRunning && !showAllLive && items.length > 4 ? items.slice(-4) : items;
  const hiddenCount = items.length - visibleItems.length;

  return (
    <div className="my-1">
      <button
        type="button"
        onClick={() => setUserExpanded(!expanded)}
        aria-expanded={expanded}
        className="flex items-center gap-1.5 rounded-md py-1 text-[12px] text-muted-foreground transition-colors hover:text-foreground"
      >
        {isRunning ? (
          <Loader2 className="size-3.5 shrink-0 animate-spin text-status-running" />
        ) : (
          <ChevronRight
            className={cn("size-3.5 shrink-0 transition-transform", expanded && "rotate-90")}
          />
        )}
        <span className={cn(hasError && "text-status-error")}>{summary}</span>
      </button>

      {hiddenFixes.length > 0 && onFix ? (
        <ChatFixes fixes={hiddenFixes} onFix={onFix} disabled={disabled} className="pb-1 pl-5" />
      ) : null}

      {/* A long run opens at once: moving that much every frame would stutter. */}
      <Reveal open={expanded} animate={items.length <= REVEAL_MAX_STEPS} className="pt-0.5">
        <div className="ml-1.5 space-y-0.5 border-l border-border/60 pl-3">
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
              <ChatAssistantCard key={item.id} item={item} />
            ) : (
              <ChatToolCard key={item.id} item={item} subSteps={sub?.get(item.id)} />
            )
          )}
        </div>
      </Reveal>
    </div>
  );
});
