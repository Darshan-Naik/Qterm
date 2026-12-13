import { memo } from "react";
import { Bot, SquareTerminal, Workflow } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ChatItem } from "./types";

const TASK_NOUN: Record<string, string> = {
  agent: "Background agent",
  command: "Background command",
};

const TASK_OUTCOME: Record<string, string> = {
  completed: "finished",
  done: "finished",
  failed: "failed",
  error: "failed",
  stopped: "was stopped",
  killed: "was stopped",
};

/** A line saying a background task ended, and how. */
export const ChatTaskItem = memo(function ChatTaskItem({ item }: { item: ChatItem }) {
  const kind = item.taskKind || "other";
  const status = (item.status || "").toLowerCase();
  const failed = status === "failed" || status === "error";
  const Icon = kind === "agent" ? Bot : kind === "command" ? SquareTerminal : Workflow;
  return (
    <div
      className={cn(
        "flex w-full min-w-0 items-center gap-1.5 py-1 text-[12.5px]",
        failed ? "text-status-error" : "text-muted-foreground"
      )}
    >
      <Icon className="size-3.5 shrink-0 opacity-75" />
      <span className="shrink-0">
        {TASK_NOUN[kind] || "Background task"} {TASK_OUTCOME[status] || "ended"}
      </span>
      {item.text ? (
        <>
          <span className="shrink-0">·</span>
          <span className="min-w-0 truncate">{item.text}</span>
        </>
      ) : null}
    </div>
  );
});
