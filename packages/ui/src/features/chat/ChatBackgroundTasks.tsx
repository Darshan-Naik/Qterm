import { memo, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ChatOrb } from "@/features/orb";
import { errorMessage } from "@/lib/errorMessage";
import { formatElapsed } from "@/lib/formatTime";
import { taskStats } from "./taskStats";
import type { ChatBackgroundTask } from "./types";

/**
 * What the agent left running in the background: one minimal clickable line
 * per task, and how long it has run.
 */
export const ChatBackgroundTasks = memo(function ChatBackgroundTasks({
  tasks,
  onOpen,
  onStop,
}: {
  tasks: ChatBackgroundTask[];
  /** Opens what a task has done so far, beside the chat. */
  onOpen?: (task: ChatBackgroundTask) => void;
  /** Stops a task; absent where the user may only watch. */
  onStop?: (task: ChatBackgroundTask) => Promise<void>;
}) {
  const [stopping, setStopping] = useState<ReadonlySet<string>>(() => new Set());
  // For one from a machine with an older Qterm, which doesn't say when it began.
  const seen = useRef(new Map<string, number>());
  const [now, setNow] = useState(() => Date.now());
  const running = tasks.length > 0;

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [running]);

  const mark = (id: string, on: boolean) =>
    setStopping((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  // Its line goes once the agent says the task has ended.
  const stop = (task: ChatBackgroundTask) => {
    mark(task.id, true);
    void onStop?.(task).catch((e) => {
      mark(task.id, false);
      toast.error(errorMessage(e, "Couldn't stop the task"));
    });
  };

  if (!running) return null;
  const began = (task: ChatBackgroundTask) => {
    if (task.startedAt) return task.startedAt;
    // Not `now`: it stands still while nothing runs.
    if (!seen.current.has(task.id)) seen.current.set(task.id, Date.now());
    return seen.current.get(task.id) ?? now;
  };

  return (
    <div className="flex flex-col gap-0.5 py-0.5" aria-label="Running in the background">
      {tasks.map((task) => {
        const orbKind = task.kind === "agent" ? "agent" : task.kind === "command" ? "command" : "working";
        const stats = taskStats({ agentType: task.agentType, usage: task.usage });
        return (
          <div
            key={task.id}
            className="group/task flex min-w-0 items-center gap-2 text-sm text-muted-foreground"
          >
            <button
              type="button"
              disabled={!onOpen}
              onClick={() => onOpen?.(task)}
              title={onOpen ? "Show what it has done" : undefined}
              className="focus-ring flex min-w-0 items-center gap-2 rounded-md py-0.5 text-left transition-colors enabled:hover:text-foreground disabled:cursor-default"
            >
              <ChatOrb kind={orbKind} size={15} className="shrink-0" />
              <span className="min-w-0 truncate text-foreground/85">{task.description || "Background task"}</span>
              {stats.map((part) => (
                <span key={part} className="shrink-0 tabular-nums">
                  · {part}
                </span>
              ))}
              <span className="shrink-0 tabular-nums">
                · {formatElapsed(now - began(task))}
              </span>
            </button>
            {onStop ? (
              <button
                type="button"
                disabled={stopping.has(task.id)}
                onClick={() => stop(task)}
                className="focus-ring shrink-0 rounded px-1.5 py-0.5 text-xs font-medium opacity-0 transition-opacity hover:bg-hover hover:text-foreground focus-visible:opacity-100 disabled:opacity-60 group-hover/task:opacity-100 pointer-coarse:opacity-100"
              >
                {stopping.has(task.id) ? "Stopping" : "Stop"}
              </button>
            ) : null}
          </div>
        );
      })}
    </div>
  );
});
