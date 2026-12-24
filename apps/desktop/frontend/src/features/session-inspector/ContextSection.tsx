import { useCallback, useEffect, useRef, useState } from "react";
import { AutoCompactControls } from "@/features/chat/AutoCompactControls";
import { ContextBreakdownList } from "@/features/chat/ContextBreakdownList";
import type { ChatContextBreakdown } from "@/features/chat/types";
import { fullTokens } from "@/lib/formatTokens";
import { ChatContextBreakdown as ReadContextBreakdown } from "../../../wailsjs/go/main/App";

/** A turn updates the total several times; the parts are counted once it settles. */
const SETTLE_MS = 800;

type Props = {
  /** The chat to break down; null when the session isn't one. */
  sessionId: string | null;
  used?: number | null;
  max?: number | null;
  model?: string;
};

/** How full the conversation is, what is filling it, and when the agent summarises it. */
export function ContextSection({ sessionId, used, max, model }: Props) {
  const [breakdown, setBreakdown] = useState<ChatContextBreakdown | null>(null);
  const requestRef = useRef(0);
  const countedRef = useRef<number | null>(null);
  const hasMeter = typeof used === "number" && typeof max === "number" && max > 0;

  const read = useCallback(async () => {
    const id = ++requestRef.current;
    if (!sessionId) return;
    const next = await ReadContextBreakdown(sessionId).catch(() => null);
    if (requestRef.current !== id) return;
    countedRef.current = next?.used ?? null;
    setBreakdown(next as ChatContextBreakdown | null);
  }, [sessionId]);

  useEffect(() => {
    requestRef.current += 1;
    countedRef.current = null;
    setBreakdown(null);
  }, [sessionId]);

  useEffect(() => {
    // Reading the parts also refreshes the total, which mustn't read them again.
    if (!sessionId || !hasMeter || countedRef.current === used) return;
    const timer = window.setTimeout(() => void read(), breakdownDelay(countedRef.current));
    return () => window.clearTimeout(timer);
  }, [sessionId, hasMeter, used, read]);

  if (!hasMeter && !model) {
    return (
      <p className="text-[12px] text-muted-foreground">
        Context details appear for chat sessions when the agent reports them.
      </p>
    );
  }

  const pct = hasMeter ? Math.min(100, Math.round((used / max) * 100)) : 0;
  return (
    <div className="space-y-2">
      {model ? (
        <div className="grid grid-cols-[72px_1fr] gap-2 text-[12px]">
          <span className="text-muted-foreground">Model</span>
          <span className="truncate text-sidebar-foreground">{model}</span>
        </div>
      ) : null}
      {hasMeter ? (
        <div className="flex justify-between text-[11px] text-muted-foreground">
          <span>Context</span>
          <span className="tabular-nums">
            {fullTokens(used)} / {fullTokens(max)} ({pct}%)
          </span>
        </div>
      ) : null}
      {breakdown?.rows.length ? (
        <ContextBreakdownList breakdown={breakdown} />
      ) : hasMeter ? (
        <div className="h-1.5 overflow-hidden rounded bg-sidebar-accent">
          <div className="h-full rounded bg-sidebar-foreground/70" style={{ width: `${pct}%` }} />
        </div>
      ) : null}
      {sessionId && breakdown?.autoCompact ? (
        <AutoCompactControls
          sessionId={sessionId}
          used={breakdown.used}
          autoCompact={breakdown.autoCompact}
          onChanged={read}
          className="pt-1"
        />
      ) : null}
    </div>
  );
}

/** The first count is wanted now; later ones once the turn stops moving the total. */
function breakdownDelay(counted: number | null): number {
  return counted === null ? 0 : SETTLE_MS;
}
