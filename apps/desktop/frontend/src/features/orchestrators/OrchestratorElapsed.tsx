import { useEffect, useState } from "react";

function formatElapsed(ms: number): string {
  const mins = Math.max(0, Math.floor(ms / 60_000));
  if (mins < 1) return "<1m";
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hours < 24) return rem ? `${hours}h ${rem}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h`;
}

/** Time since the orchestrator started, frozen once it ends. */
export function OrchestratorElapsed({ startedAt, endedAt }: { startedAt?: number; endedAt?: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (endedAt || !startedAt) return;
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, [startedAt, endedAt]);
  if (!startedAt) return null;
  return (
    <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-muted-foreground" title="Elapsed">
      {formatElapsed((endedAt || now) - startedAt)}
    </span>
  );
}
