import { memo, useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { MinimapTick } from "./MinimapTick";
import { entryBeingRead, type ChatMinimapEntry } from "./minimapEntries";

// Not worth a map until there is somewhere to go.
const MIN_ENTRIES = 3;
// How far below the top of the view a message may start and still count as the one being read.
const READING_LINE_PX = 96;
// How long the pointer rests on the strip before it says what is there. From then on each tick answers at once.
const HINT_DELAY_MS = 80;

export const userMessageElement = (scroller: HTMLElement, id: string): HTMLElement | null =>
  scroller.querySelector<HTMLElement>(`[data-chat-user="${CSS.escape(id)}"]`);

/**
 * The conversation's table of contents: a tick per message the user sent, down
 * the right edge. The one being read is long; hover shows what was asked and where
 * it ended up, click goes there.
 */
export const ChatMinimap = memo(function ChatMinimap({
  entries,
  scrollRef,
  topOf,
  onJump,
}: {
  entries: ChatMinimapEntry[];
  scrollRef: RefObject<HTMLDivElement | null>;
  /** Top edge of a message in viewport coordinates (or +/-Infinity when virtualized off screen). */
  topOf: (id: string) => number;
  /** Scrolls to a message, mounting it first if it is out of the mounted window. */
  onJump: (id: string) => void;
}) {
  const [activeId, setActiveId] = useState<string | null>(null);
  // One tooltip for the whole strip, moved to the tick under the pointer. What it
  // said last stays with it while it fades.
  const [hint, setHint] = useState<{ entry: ChatMinimapEntry; top: number; height: number } | null>(null);
  const [hinting, setHinting] = useState(false);
  const hintTimer = useRef(0);
  const shown = entries.length >= MIN_ENTRIES;

  // Follows the scroll position at most once a frame.
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller || !shown) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      // At the very end the last message may be too short to reach the line.
      if (scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 4) {
        setActiveId(entries[entries.length - 1].id);
        return;
      }
      const line = scroller.getBoundingClientRect().top + READING_LINE_PX;
      setActiveId(entryBeingRead(entries, line, topOf));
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
  }, [entries, scrollRef, topOf, shown]);

  const dropHint = useCallback(() => {
    window.clearTimeout(hintTimer.current);
    setHinting(false);
  }, []);
  const onHint = useCallback(
    (entry: ChatMinimapEntry | null, tick: HTMLElement) => {
      dropHint();
      if (!entry) return;
      setHint({ entry, top: tick.offsetTop, height: tick.offsetHeight });
      hintTimer.current = window.setTimeout(() => setHinting(true), hinting ? 0 : HINT_DELAY_MS);
    },
    [dropHint, hinting]
  );
  useEffect(() => () => window.clearTimeout(hintTimer.current), []);

  if (!shown) return null;
  // The entry as it is now: its reply may arrive while the pointer rests on it.
  const said = hint && (entries.find((e) => e.id === hint.entry.id) ?? hint.entry);

  return (
    <nav
      aria-label="Messages in this conversation"
      onPointerLeave={dropHint}
      // Left out of a narrow split, where what is said reaches the edge.
      className="absolute right-2.5 top-1/2 z-10 hidden max-h-[70%] -translate-y-1/2 flex-col @lg/chat-body:flex"
    >
      {entries.map((entry) => (
        <MinimapTick key={entry.id} entry={entry} active={entry.id === activeId} onJump={onJump} onHint={onHint} />
      ))}
      {hint && said ? (
        <Tooltip open={hinting} onOpenChange={(open) => !open && dropHint()}>
          <TooltipTrigger asChild>
            <span
              aria-hidden
              className="pointer-events-none absolute right-0 w-5"
              style={{ top: hint.top, height: hint.height }}
            />
          </TooltipTrigger>
          <TooltipContent side="left" align="center" className="max-w-sm space-y-1 px-3 py-2">
            <p className="line-clamp-2 text-xs font-medium">{said.prompt}</p>
            {said.reply ? (
              <p className="line-clamp-2 border-t border-border/60 pt-1 text-xs text-muted-foreground">{said.reply}</p>
            ) : null}
          </TooltipContent>
        </Tooltip>
      ) : null}
    </nav>
  );
});
