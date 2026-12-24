import { memo, useEffect, useRef, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { WithTooltip } from "@/components/ui/tooltip";
import { ChatOrb } from "@/features/orb";
import { fullTokens } from "@/lib/formatTokens";
import { cn } from "@/lib/utils";
import { ChatContextBreakdown as ReadContextBreakdown } from "../../../wailsjs/go/main/App";
import { AutoCompactControls } from "./AutoCompactControls";
import { ContextBreakdownList } from "./ContextBreakdownList";
import type { ChatContextBreakdown } from "./types";

const RING_RADIUS = 6;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
/** From here the ring turns the waiting colour. */
const FULL_PCT = 80;

type ChatContextMeterProps = {
  sessionId: string;
  used?: number;
  max?: number;
  /** The session isn't the user's to change. */
  locked?: boolean;
  /** The agent has work on, which changing how it runs would end. */
  busy?: boolean;
};

/**
 * How full the conversation is: a ring that fills as it grows, the numbers
 * on hover, and on click what is taking the space.
 */
export const ChatContextMeter = memo(function ChatContextMeter({
  sessionId,
  used,
  max,
  locked = false,
  busy = false,
}: ChatContextMeterProps) {
  const [open, setOpen] = useState(false);
  // undefined while it is being read; null when the agent couldn't say.
  const [breakdown, setBreakdown] = useState<ChatContextBreakdown | null | undefined>(undefined);
  // Only the latest read lands: a slow one for another session or an
  // earlier open is dropped.
  const requestRef = useRef(0);

  useEffect(() => {
    requestRef.current += 1;
    setOpen(false);
    setBreakdown(undefined);
  }, [sessionId]);

  if (!max || max <= 0 || used == null || used < 0) return null;
  const pct = Math.min(100, Math.max(0, Math.round((used / max) * 100)));

  const read = (): Promise<void> => {
    const id = ++requestRef.current;
    return ReadContextBreakdown(sessionId)
      .then((b) => {
        if (requestRef.current === id) setBreakdown(b as ChatContextBreakdown);
      })
      .catch(() => {
        if (requestRef.current === id) setBreakdown(null);
      });
  };

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) return;
    // Read afresh on each open: it changes every turn. Reading it also
    // brings the ring up to date.
    setBreakdown(undefined);
    void read();
  };

  const shownUsed = breakdown?.used || used;
  const shownMax = breakdown?.max || max;

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      {/* The hover text would sit on top of the breakdown, so it steps aside. */}
      <WithTooltip
        side="top"
        disabled={open}
        label={
          <div className="max-w-60">
            <div className="font-medium">{pct}% of the conversation's space used</div>
            <div className="text-muted-foreground">
              {fullTokens(used)} of {fullTokens(max)} tokens. Click to see what is using it.
            </div>
          </div>
        }
      >
        <PopoverTrigger
          aria-label={`${pct}% of the conversation's space used`}
          className={cn(
            "flex size-7 items-center justify-center rounded-md transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            pct >= FULL_PCT ? "text-[color:var(--color-status-waiting)]" : "text-muted-foreground"
          )}
        >
          {/* Fills clockwise from the top. */}
          <svg viewBox="0 0 16 16" className="size-4 -rotate-90" aria-hidden>
            <circle cx="8" cy="8" r={RING_RADIUS} fill="none" stroke="currentColor" strokeWidth="2" className="opacity-25" />
            {/* A round cap draws a dot even at 0%, so the arc goes until there is some. */}
            {pct > 0 ? (
              <circle
                cx="8"
                cy="8"
                r={RING_RADIUS}
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeDasharray={RING_LENGTH}
                strokeDashoffset={RING_LENGTH * (1 - pct / 100)}
                className="transition-[stroke-dashoffset] duration-300"
              />
            ) : null}
          </svg>
        </PopoverTrigger>
      </WithTooltip>

      <PopoverContent align="end" side="top" className="w-72 overflow-y-auto overscroll-contain p-3">
        <div className="flex items-baseline justify-between gap-3 pb-2">
          <span className="text-[13px] font-medium">Conversation space</span>
          <span className="text-[11.5px] tabular-nums text-muted-foreground">
            {fullTokens(shownUsed)} / {fullTokens(shownMax)}
          </span>
        </div>
        {breakdown === undefined ? (
          <div className="flex items-center gap-2 py-1 text-[12px] text-muted-foreground">
            <ChatOrb size={16} />
            Counting…
          </div>
        ) : !breakdown || breakdown.rows.length === 0 ? (
          <div className="py-1 text-[12px] text-muted-foreground">This agent reports totals only.</div>
        ) : (
          <ContextBreakdownList breakdown={breakdown} />
        )}
        {breakdown?.autoCompact ? (
          <AutoCompactControls
            sessionId={sessionId}
            used={breakdown.used}
            autoCompact={breakdown.autoCompact}
            locked={locked}
            busy={busy}
            onChanged={read}
            onCompact={() => setOpen(false)}
            className="mt-3 border-t border-border pt-3"
          />
        ) : (
          <div className="pt-2.5 text-[11px] text-muted-foreground">
            The agent summarises earlier parts when this fills up.
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
});
