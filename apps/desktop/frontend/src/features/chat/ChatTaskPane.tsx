import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Square, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ChatOrb } from "@/features/orb";
import { errorMessage } from "@/lib/errorMessage";
import { useUI } from "@/store/ui";
import { ChatReadTask, ChatStopTask } from "../../../wailsjs/go/main/App";
import { ChatItemView } from "./ChatItemView";
import { ChatStepGroup } from "./ChatStepGroup";
import { openChatDiff, openChatFile } from "./chatFileLinks";
import { ChatTimelineContext, type ChatTimelineActions } from "./chatTimelineContext";
import { isPlanLikeItem } from "./planSteps";
import { taskStats } from "./taskStats";
import { buildTimeline, type Timeline } from "./timeline";
import type { ChatBackgroundTask, ChatTaskLog } from "./types";

const POLL_MS = 2_000;

/**
 * What one background task has done so far, beside the conversation: a
 * sub-agent's own steps and messages, or the tail of a command's output.
 * Beside rather than over it, so the conversation stays readable while its
 * work is followed.
 */
export function ChatTaskPane({
  sessionId,
  task,
  running,
  readOnly,
  onClose,
}: {
  sessionId: string;
  task: ChatBackgroundTask;
  /** Still running: the pane stays open, and readable, after it ends. */
  running: boolean;
  readOnly?: boolean;
  onClose: () => void;
}) {
  const cwd = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.cwd || "");
  const projectId = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.projectId || "");
  const [log, setLog] = useState<ChatTaskLog | null>(null);
  const [stopping, setStopping] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const timelineRef = useRef<Timeline | null>(null);
  const { id: taskId, kind } = task;

  useEffect(() => {
    setLog(null);
    setStopping(false);
    timelineRef.current = null;
    let alive = true;
    const load = () =>
      void ChatReadTask(sessionId, taskId, kind)
        .then((next) => {
          // Keep the last good read: a task that just ended can briefly have
          // nothing readable, and blanking the pane helps nobody.
          if (alive && next) setLog((cur) => (next.kind === "unavailable" && cur ? cur : (next as ChatTaskLog)));
        })
        .catch(() => undefined);
    load();
    // Polled only while it runs; a finished task's record no longer changes.
    if (!running) return () => void (alive = false);
    const id = window.setInterval(load, POLL_MS);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [sessionId, taskId, kind, running]);

  const timeline = useMemo(() => {
    if (log?.kind !== "agent") return null;
    const next = buildTimeline(log.items || [], running, isPlanLikeItem, timelineRef.current);
    timelineRef.current = next;
    return next;
  }, [log, running]);

  // Follow the work as it grows.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [log]);

  // The sub-agent's own steps: readable, file links open, nothing acts.
  const onOpenFile = useCallback((path: string) => openChatFile(cwd, path), [cwd]);
  const onOpenDiff = useCallback((path: string) => openChatDiff(projectId, cwd, path), [projectId, cwd]);
  const actions = useMemo<ChatTimelineActions>(
    () => ({
      sessionId,
      cwd,
      projectId,
      disabled: true,
      canRetry: false,
      onOpenFile,
      onOpenDiff,
      extensionBlocks: [],
    }),
    [sessionId, cwd, projectId, onOpenFile, onOpenDiff]
  );

  const stats = taskStats({
    agentType: task.agentType || (log?.kind === "agent" ? log.agentType : undefined),
    model: log?.kind === "agent" ? log.model : undefined,
    usage: task.usage || (log?.kind === "agent" ? log.usage || undefined : undefined),
    withDuration: true,
  });

  const stop = () => {
    setStopping(true);
    void ChatStopTask(sessionId, taskId).catch((e) => {
      setStopping(false);
      toast.error(errorMessage(e, "Couldn't stop the task"));
    });
  };

  return (
    <aside className="flex h-full w-[min(28rem,45%)] shrink-0 flex-col border-l border-border/60 bg-panel">
      <div className="flex items-start gap-2 border-b border-border/60 px-4 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium text-foreground" title={task.description}>
            {task.description || "Background task"}
          </p>
          <p className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
            {running ? <ChatOrb kind={kind === "agent" ? "agent" : "command"} size={14} /> : null}
            {kind === "agent" ? "Background agent" : "Background command"} · {running ? "running" : "finished"}
          </p>
          {stats.length > 0 ? (
            <p className="mt-0.5 truncate text-[11.5px] tabular-nums text-muted-foreground">{stats.join(" · ")}</p>
          ) : null}
        </div>
        {running && !readOnly ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-6 shrink-0 gap-1 px-2 text-[12px] text-muted-foreground"
            disabled={stopping}
            onClick={stop}
          >
            <Square className="size-2.5 fill-current" />
            {stopping ? "Stopping" : "Stop"}
          </Button>
        ) : null}
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-6 shrink-0 text-muted-foreground"
          onClick={onClose}
          aria-label="Close"
        >
          <X className="size-3.5" />
        </Button>
      </div>
      <div ref={scrollRef} className="min-h-0 flex-1 select-text overflow-auto px-4 py-3">
        {!log ? (
          <div className="flex items-center gap-2 text-[12px] text-muted-foreground">
            <ChatOrb size={16} />
            Loading…
          </div>
        ) : log.kind === "agent" && timeline ? (
          <ChatTimelineContext.Provider value={actions}>
            <div className="flex flex-col gap-2">
              {timeline.entries.map((entry) =>
                entry.kind === "steps" ? (
                  <ChatStepGroup key={entry.key} items={entry.items} live={entry.live} sub={entry.sub} />
                ) : (
                  <ChatItemView key={entry.key} item={entry.item} disabled />
                )
              )}
            </div>
          </ChatTimelineContext.Provider>
        ) : log.kind === "command" ? (
          <>
            {log.truncated ? (
              <p className="pb-1 text-[11px] text-muted-foreground">Showing the end of the output.</p>
            ) : null}
            <pre className="whitespace-pre-wrap break-words font-mono text-[11.5px] leading-[1.5] text-foreground/90">
              {log.output || "No output yet."}
            </pre>
          </>
        ) : (
          <p className="text-[12px] text-muted-foreground">Nothing recorded yet.</p>
        )}
      </div>
    </aside>
  );
}
