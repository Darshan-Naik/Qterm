import { useCallback, useEffect, useRef, useState } from "react";
import { AutoCompactControls } from "@/features/chat/AutoCompactControls";
import { ContextBreakdownList } from "@/features/chat/ContextBreakdownList";
import type { ChatContextBreakdown } from "@/features/chat/types";
import { UsageBar } from "@/features/usage/UsageBar";
import { fullTokens } from "@/lib/formatTokens";
import { ChatContextBreakdown as ReadContextBreakdown } from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { ChatContext, type ChatContextSnap } from "./api";
import { useRefresh } from "./inspectorContext";
import { InspectorSection } from "./InspectorSection";

/** A turn updates the total several times; the parts are counted once it settles. */
const SETTLE_MS = 800;

/** How full a chat's context is, kept current by its agent. Null for a session that isn't a chat. */
function useContextMeter(sessionId: string | null) {
  const [context, setContext] = useState<ChatContextSnap | null>(null);
  const seq = useRef(0);

  const read = useCallback(async () => {
    const id = ++seq.current;
    const snap = sessionId ? await ChatContext(sessionId).catch(() => null) : null;
    if (seq.current === id) setContext(snap && snap.max > 0 ? snap : null);
  }, [sessionId]);

  useEffect(() => {
    void read();
    if (!sessionId) return;
    const off = EventsOn("chat:context", (ev: { sessionId?: string } & Partial<ChatContextSnap>) => {
      if (ev?.sessionId !== sessionId || typeof ev.max !== "number" || ev.max <= 0) return;
      seq.current += 1;
      setContext({ used: ev.used ?? 0, max: ev.max });
    });
    return () => off?.();
  }, [sessionId, read]);

  return { context, read };
}

/** How full the conversation is, what is filling it, and when the agent summarises it. */
export function ContextSection({ sessionId }: { sessionId: string | null }) {
  const { context, read } = useContextMeter(sessionId);
  useRefresh(read);
  const pct = context ? Math.min(100, Math.round((context.used / context.max) * 100)) : undefined;
  return (
    <InspectorSection id="context" summary={pct === undefined ? undefined : `${pct}%`} percent={pct}>
      <ContextBody sessionId={sessionId} context={context} />
    </InspectorSection>
  );
}

function ContextBody({ sessionId, context }: { sessionId: string | null; context: ChatContextSnap | null }) {
  const used = context?.used ?? 0;
  const max = context?.max ?? 0;
  const hasMeter = max > 0;
  const [breakdown, setBreakdown] = useState<ChatContextBreakdown | null>(null);
  const requestRef = useRef(0);
  const countedRef = useRef<number | null>(null);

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

  if (!hasMeter) {
    return (
      <p className="text-xs text-muted-foreground">
        {sessionId ? "Fills in after the agent's first reply." : "Shown for sessions in the chat view."}
      </p>
    );
  }

  const pct = Math.min(100, Math.round((used / max) * 100));
  return (
    <div className="space-y-2">
      <div className="flex justify-between text-xs">
        <span>{pct}% used</span>
        <span className="tabular-nums text-meta text-muted-foreground">
          {fullTokens(used)} / {fullTokens(max)}
        </span>
      </div>
      {breakdown?.rows.length ? (
        <ContextBreakdownList breakdown={breakdown} />
      ) : (
        <UsageBar percent={pct} />
      )}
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
