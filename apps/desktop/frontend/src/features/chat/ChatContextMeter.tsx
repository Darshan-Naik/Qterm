import { memo, useState } from "react";
import { Loader2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { WithTooltip } from "@/components/ui/tooltip";
import { fullTokens } from "@/lib/formatTokens";
import { cn } from "@/lib/utils";
import { ChatContextBreakdown as ReadContextBreakdown } from "../../../wailsjs/go/main/App";
import { ContextBreakdownList } from "./ContextBreakdownList";
import type { ChatContextBreakdown } from "./types";

const RING_RADIUS = 6;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;
/** From here the ring turns the waiting colour. */
const FULL_PCT = 80;

type ChatContextMeterProps = { sessionId: string; used?: number; max?: number };

/**
 * How full the conversation is: a ring that fills as it grows, the numbers
 * on hover, and on click what is taking the space.
 */
export const ChatContextMeter = memo(function ChatContextMeter({ sessionId, used, max }: ChatContextMeterProps) {
  const [open, setOpen] = useState(false);
  // undefined while it is being read; null when the agent couldn't say.
  const [breakdown, setBreakdown] = useState<ChatContextBreakdown | null | undefined>(undefined);
  if (!max || max <= 0 || used == null || used < 0) return null;
  const pct = Math.min(100, Math.round((used / max) * 100));

  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) return;
    // Read afresh on each open: it changes every turn.
    setBreakdown(undefined);
    void ReadContextBreakdown(sessionId)
      .then((b) => setBreakdown(b as ChatContextBreakdown))
      .catch(() => setBreakdown(null));
  };

  const shownUsed = breakdown?.used || used;
  const shownMax = breakdown?.max || max;

  return (
    <DropdownMenu open={open} onOpenChange={onOpenChange}>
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
        <DropdownMenuTrigger
          aria-label={`${pct}% of the conversation's space used`}
          className={cn(
            "flex size-7 items-center justify-center rounded-md transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            pct >= FULL_PCT ? "text-[color:var(--color-status-waiting)]" : "text-muted-foreground"
          )}
        >
          {/* Fills clockwise from the top. */}
          <svg viewBox="0 0 16 16" className="size-4 -rotate-90" aria-hidden>
            <circle cx="8" cy="8" r={RING_RADIUS} fill="none" stroke="currentColor" strokeWidth="2" className="opacity-25" />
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
          </svg>
        </DropdownMenuTrigger>
      </WithTooltip>

      <DropdownMenuContent align="end" side="top" className="w-72 p-3">
        <div className="flex items-baseline justify-between gap-3 pb-2">
          <span className="text-[13px] font-medium">Conversation space</span>
          <span className="text-[11.5px] tabular-nums text-muted-foreground">
            {fullTokens(shownUsed)} / {fullTokens(shownMax)}
          </span>
        </div>
        {breakdown === undefined ? (
          <div className="flex items-center gap-2 py-1 text-[12px] text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" />
            Counting…
          </div>
        ) : !breakdown || breakdown.rows.length === 0 ? (
          <div className="py-1 text-[12px] text-muted-foreground">This agent reports totals only.</div>
        ) : (
          <ContextBreakdownList breakdown={breakdown} />
        )}
        <div className="pt-2.5 text-[11px] text-muted-foreground">
          The agent summarises earlier parts when this fills up.
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
});
