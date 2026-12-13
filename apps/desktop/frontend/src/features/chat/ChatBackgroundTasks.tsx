import { memo, useEffect, useRef, useState } from "react";
import { ChatOrb } from "@/features/orb";
import type { ChatBackgroundTask } from "./types";

function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return s % 60 ? `${m}m ${s % 60}s` : `${m}m`;
}

/**
 * What the agent left running between turns. Timed from when this view first
 * saw each task; the clock ticks only while there is something running.
 */
export const ChatBackgroundTasks = memo(function ChatBackgroundTasks({
  tasks,
}: {
  tasks: ChatBackgroundTask[];
}) {
  const starts = useRef(new Map<string, number>());
  const [now, setNow] = useState(() => Date.now());
  const running = tasks.length > 0;

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [running]);

  if (!running) return null;
  const live = new Set(tasks.map((t) => t.id));
  for (const id of starts.current.keys()) if (!live.has(id)) starts.current.delete(id);

  return (
    <div className="flex flex-col gap-0.5 py-1" aria-label="Running in the background">
      {tasks.map((task) => {
        if (!starts.current.has(task.id)) starts.current.set(task.id, now);
        const orbKind = task.kind === "agent" ? "agent" : task.kind === "command" ? "command" : "working";
        return (
          <div key={task.id} className="flex min-w-0 items-center gap-2 text-[12.5px] text-muted-foreground">
            <ChatOrb kind={orbKind} size={16} className="shrink-0" />
            <span className="min-w-0 truncate text-foreground/85">{task.description || "Background task"}</span>
            {task.agentType ? <span className="shrink-0">· {task.agentType}</span> : null}
            <span className="shrink-0 tabular-nums">
              · {formatElapsed(now - (starts.current.get(task.id) ?? now))}
            </span>
          </div>
        );
      })}
    </div>
  );
});
