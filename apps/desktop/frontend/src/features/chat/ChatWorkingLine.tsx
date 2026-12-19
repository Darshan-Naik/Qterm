import { memo, useEffect, useRef, useState } from "react";
import { ChatOrb } from "@/features/orb";
import { formatElapsed } from "@/lib/formatTime";
import { liveActivity } from "./stepSummary";
import type { ChatItem } from "./types";

function formatActivity(activity?: string): string {
  if (!activity) return "Working…";
  switch (activity) {
    case "thinking":
      return "Thinking…";
    case "editing":
      return "Editing files…";
    case "tool_use":
      return "Running a tool…";
    case "running":
      return "Running a command…";
    case "compacting":
      return "Compacting context…";
    default: {
      const cleaned = activity.replaceAll("_", " ").trim();
      return cleaned ? `${cleaned.charAt(0).toUpperCase() + cleaned.slice(1)}…` : "Working…";
    }
  }
}

/**
 * The line beside the working orb: what the agent is doing now and, for a
 * named step, how long that step has run, then the turn's total. Owns its own
 * 1s tick so the timeline above isn't re-rendered every second.
 */
export const ChatWorkingLine = memo(function ChatWorkingLine({
  sessionId,
  activity,
  liveItem,
}: {
  sessionId: string;
  activity?: string;
  /** The last item of the running turn, unless it is the user's message. */
  liveItem?: ChatItem;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [turnStart, setTurnStart] = useState(() => Date.now());
  useEffect(() => {
    const started = Date.now();
    setTurnStart(started);
    setNow(started);
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [sessionId]);

  const step = liveActivity(liveItem);
  const stepId = step ? liveItem?.id : undefined;
  // When the step in hand was first seen, so a long command says so instead
  // of hiding in the turn's total.
  const stepStartRef = useRef<{ id: string; at: number } | null>(null);
  if (stepId && stepStartRef.current?.id !== stepId) {
    stepStartRef.current = { id: stepId, at: Date.now() };
  }
  const stepMs = stepId && stepStartRef.current ? now - stepStartRef.current.at : 0;
  const turnMs = now - turnStart;
  const compacting = activity === "compacting" || step === "Compacting context";
  const tool = liveItem?.kind === "tool" && liveItem.status === "running" ? liveItem.name : undefined;

  return (
    <div className="mt-1 flex items-center gap-2 text-[13px] text-muted-foreground">
      <ChatOrb size={18} kind={compacting ? "compacting" : "working"} tool={compacting ? undefined : tool} />
      {step ? (
        <>
          <span className="min-w-0 truncate text-foreground/85">{step}</span>
          {stepMs >= 1000 ? (
            <span className="shrink-0 tabular-nums">{formatElapsed(stepMs)}</span>
          ) : null}
          {turnMs >= 1000 && turnMs - stepMs >= 1000 ? (
            <span className="shrink-0 tabular-nums text-muted-foreground/60">
              · {formatElapsed(turnMs)}
            </span>
          ) : null}
        </>
      ) : (
        <>
          <span className="min-w-0 truncate">{formatActivity(activity)}</span>
          {turnMs >= 1000 ? (
            <span className="shrink-0 tabular-nums text-muted-foreground/70">
              {formatElapsed(turnMs)}
            </span>
          ) : null}
        </>
      )}
    </div>
  );
});
