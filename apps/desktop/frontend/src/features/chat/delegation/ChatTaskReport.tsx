import { Bot } from "lucide-react";
import { ChatFramedNotice } from "../ChatFramedNotice";
import { useChatTimeline } from "../chatTimelineContext";
import type { TaskReport } from "./taskMessages";

const TONE: Record<TaskReport["what"], string | undefined> = {
  done: "text-status-success",
  failed: "text-status-error",
  "held up": "text-status-waiting",
  stopped: undefined,
};

/**
 * What came of a task the agent delegated. The card where it did says how it
 * went; this is the point at which the agent was told.
 */
export function ChatTaskReport({ id, report }: { id: string; report: TaskReport }) {
  const { onOpenStarted } = useChatTimeline();
  return (
    <ChatFramedNotice
      id={id}
      icon={<Bot className="size-3.5 shrink-0" />}
      label={
        <>
          Task <span className={TONE[report.what]}>{report.what}</span> ·{" "}
          <span className="font-medium text-foreground/85">{report.title}</span>
        </>
      }
      toggleLabel="result"
      body={report.body}
      action={onOpenStarted ? { label: "Open", run: () => onOpenStarted(report.sessionId) } : undefined}
    />
  );
}
