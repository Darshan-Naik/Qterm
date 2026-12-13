import { memo, useEffect, useState, type RefObject } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export type ChatMinimapEntry = { id: string; prompt: string; reply?: string };

// Not worth a map until there is somewhere to go.
const MIN_ENTRIES = 3;
// How far below the top of the view a message may start and still count as the one being read.
const READING_LINE_PX = 96;

export const userMessageElement = (scroller: HTMLElement, id: string): HTMLElement | null =>
  scroller.querySelector<HTMLElement>(`[data-chat-user="${CSS.escape(id)}"]`);

/**
 * The conversation's table of contents: a tick per message the user sent,
 * down the right edge. The one being read is long; hover shows what was
 * asked, click goes there.
 */
export const ChatMinimap = memo(function ChatMinimap({
  entries,
  scrollRef,
  onJump,
}: {
  entries: ChatMinimapEntry[];
  scrollRef: RefObject<HTMLDivElement | null>;
  /** Scrolls to a message, mounting it first if it is out of the mounted tail. */
  onJump: (id: string) => void;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const shown = entries.length >= MIN_ENTRIES;

  // Follows the scroll position at most once a frame.
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller || !shown) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const line = scroller.getBoundingClientRect().top + READING_LINE_PX;
      let current: string | null = null;
      for (const entry of entries) {
        const el = userMessageElement(scroller, entry.id);
        if (!el) continue;
        if (el.getBoundingClientRect().top > line) break;
        current = entry.id;
      }
      if (scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 4) {
        current = entries[entries.length - 1]?.id ?? current;
      }
      setActiveId(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      scroller.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [entries, scrollRef, shown]);

  if (!shown) return null;

  return (
    <nav
      aria-label="Messages in this conversation"
      className="absolute right-2.5 top-1/2 z-10 flex max-h-[70%] -translate-y-1/2 flex-col"
    >
      {entries.map((entry) => {
        const active = entry.id === activeId;
        return (
          <Tooltip key={entry.id} delayDuration={80}>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={entry.prompt.slice(0, 80)}
                aria-current={active ? "true" : undefined}
                onClick={() => onJump(entry.id)}
                className="group/tick flex h-2.5 min-h-[3px] w-5 shrink items-center justify-end focus-visible:outline-none"
              >
                <span
                  className={cn(
                    "h-[2px] rounded-full transition-[width,background-color] duration-150 ease-out group-hover/tick:w-4 group-hover/tick:bg-foreground group-focus-visible/tick:w-4 group-focus-visible/tick:bg-foreground",
                    active ? "w-4 bg-foreground" : "w-2 bg-muted-foreground/45"
                  )}
                />
              </button>
            </TooltipTrigger>
            <TooltipContent side="left" align="center" className="max-w-sm space-y-1 px-3 py-2">
              <p className="line-clamp-2 text-[12px] font-medium leading-snug">{entry.prompt}</p>
              {entry.reply ? (
                <p className="line-clamp-2 border-t border-border/50 pt-1 text-[11px] leading-snug text-muted-foreground">
                  {entry.reply}
                </p>
              ) : null}
            </TooltipContent>
          </Tooltip>
        );
      })}
    </nav>
  );
});
