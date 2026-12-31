import { memo } from "react";
import { Bot, ChevronRight } from "lucide-react";
import { Reveal } from "@/components/ui/reveal";
import { cn } from "@/lib/utils";
import { ChatAssistantCard } from "./ChatAssistantCard";
import { ChatToolCard } from "./ChatToolCard";
import { useChatTimeline } from "./chatTimelineContext";
import { isDeclined } from "./toolCalls";
import { callSummary } from "./toolInput";
import { toolLook } from "./toolLook";
import type { ChatItem } from "./types";
import { useKeptOpen } from "./useKeptOpen";

/**
 * What a sub-agent did, under the call that started it: folded to a line,
 * showing its latest step while it works, so a delegated job isn't a silent
 * spinner and its steps don't flood the main thread.
 */
export const ChatSubAgentSteps = memo(function ChatSubAgentSteps({
  callId,
  steps,
  running,
}: {
  /** The call that started it. */
  callId: string;
  steps: ChatItem[];
  running: boolean;
}) {
  const { cwd } = useChatTimeline();
  const [open, setOpen] = useKeptOpen(`sub-${callId}`);
  const last = steps[steps.length - 1];
  const failed = steps.filter((s) => s.status === "error" && !isDeclined(s)).length;
  const count = steps.filter((s) => s.kind === "tool").length;
  const latest = last
    ? `${toolLook(last.name, last.status === "running" ? "running" : "done", last.input).verb} ${callSummary(last.summary || "", last.input, cwd)}`.trim()
    : "";

  return (
    <div className="ml-5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="focus-ring rounded-sm flex w-full min-w-0 items-center gap-1.5 py-0.5 text-left text-xs text-muted-foreground transition-colors hover:text-foreground"
      >
        <ChevronRight className={cn("size-3 shrink-0 transition-transform", open && "rotate-90")} />
        <Bot className="size-3 shrink-0 opacity-75" />
        <span className="shrink-0">
          {count === 1 ? "1 step" : `${count} steps`}
          {failed ? <span className="text-status-error"> · {failed} failed</span> : null}
        </span>
        {running && !open && latest ? (
          <span className="min-w-0 truncate font-mono text-meta text-muted-foreground/80">· {latest}</span>
        ) : null}
      </button>
      <Reveal open={open}>
        <div className="ml-1.5 space-y-0.5 border-l border-border/60 pl-3">
          {steps.map((step) =>
            step.kind === "thinking" ? (
              <ChatAssistantCard key={step.id} item={step} />
            ) : (
              <ChatToolCard key={step.id} item={step} nested />
            )
          )}
        </div>
      </Reveal>
    </div>
  );
});
