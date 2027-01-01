import { memo, useMemo } from "react";
import { ChevronRight } from "lucide-react";
import { Reveal } from "@/components/ui/reveal";
import { cn } from "@/lib/utils";
import { ChatAssistantCard } from "./ChatAssistantCard";
import { ChatFixes } from "./ChatFixes";
import { ChatToolCard } from "./ChatToolCard";
import { useChatTimeline } from "./chatTimelineContext";
import { fixesIn, summarizeSteps } from "./stepSummary";
import type { ChatItem } from "./types";
import { useKeptOpen } from "./useKeptOpen";

const REVEAL_MAX_STEPS = 40;

/**
 * Groups consecutive tool calls and thinking items behind a single minimal
 * disclosure line. Always collapsed by default (even while running) so the
 * timeline stays quiet; clicking expands all steps on demand.
 */
export const ChatStepGroup = memo(function ChatStepGroup({
  items,
  sub,
  reveal = false,
}: {
  items: ChatItem[];
  /** Something in it is being gone to: it opens. */
  reveal?: boolean;
  /** Steps of sub-agents started in this run, by the delegating call's id. */
  sub?: ReadonlyMap<string, ChatItem[]>;
}) {
  const { disabled, onFix, waitingCalls } = useChatTimeline();
  const [expanded, setExpanded] = useKeptOpen(`steps-${items[0]?.id}`);
  if (reveal && !expanded) setExpanded(true);
  const summary = useMemo(() => summarizeSteps(items, waitingCalls), [items, waitingCalls]);
  // Closed, the group still offers the way out of a step that failed.
  const hiddenFixes = useMemo(() => (expanded ? [] : fixesIn(items)), [expanded, items]);

  return (
    <div className="flex flex-col">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="focus-ring rounded-sm flex items-center gap-1.5 py-1 text-left text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <span className="min-w-0 truncate">{summary}</span>
        <ChevronRight
          className={cn("size-3.5 shrink-0 transition-transform", expanded && "rotate-90")}
        />
      </button>

      {hiddenFixes.length > 0 && onFix ? (
        <ChatFixes fixes={hiddenFixes} onFix={onFix} disabled={disabled} className="pb-1" />
      ) : null}

      {/* A long run opens at once: moving that much every frame would stutter. */}
      <Reveal open={expanded} animate={items.length <= REVEAL_MAX_STEPS}>
        <div className="flex flex-col border-l border-border/60 pl-3">
          {items.map((item) =>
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
