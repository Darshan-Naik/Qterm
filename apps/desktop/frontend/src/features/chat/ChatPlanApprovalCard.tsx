import { useState } from "react";
import { ClipboardList, FileText, PencilLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUI } from "@/store/ui";
import { ChatMarkdown } from "./ChatMarkdown";
import { openChatFile } from "./chatFileLinks";
import type { ChatApprovalPlan, ChatApprovalResponse } from "./types";

/**
 * A plan the agent wants approved before it starts. It reads as a document,
 * can be edited (the agent then works from the user's version), or sent back
 * with a note, which keeps the agent planning.
 */
export function ChatPlanApprovalCard({
  sessionId,
  plan,
  disabled,
  onRespond,
}: {
  sessionId: string;
  plan: ChatApprovalPlan;
  disabled?: boolean;
  onRespond: (resp: ChatApprovalResponse) => void;
}) {
  const cwd = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.cwd || "");
  const [edited, setEdited] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const changed = edited !== null && edited !== plan.text;

  return (
    <div className="mb-2 flex flex-col gap-2 rounded-xl border border-status-waiting/50 bg-card px-3.5 py-3 text-[12.5px] shadow-sm">
      <div className="flex items-center gap-2">
        <ClipboardList className="size-4 shrink-0 text-status-waiting" />
        <p className="min-w-0 flex-1 font-medium text-foreground">The agent has a plan ready</p>
      </div>
      {edited !== null ? (
        <textarea
          autoFocus
          value={edited}
          disabled={disabled}
          onChange={(e) => setEdited(e.target.value)}
          spellCheck={false}
          className="block h-[40vh] w-full resize-y rounded-md border border-input bg-panel p-3 font-mono text-[12px] leading-relaxed focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        />
      ) : (
        <div className="max-h-[40vh] overflow-auto rounded-md border border-border/60 bg-panel p-3 text-[13px] leading-relaxed">
          <ChatMarkdown source={plan.text} />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px]">
        <button
          type="button"
          disabled={disabled}
          onClick={() => setEdited(edited === null ? plan.text : null)}
          className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline"
        >
          <PencilLine className="size-3" />
          {edited === null ? "Edit the plan" : changed ? "Discard my edits" : "Stop editing"}
        </button>
        {plan.filePath ? (
          <button
            type="button"
            onClick={() => openChatFile(cwd, plan.filePath!)}
            className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline"
          >
            <FileText className="size-3" />
            Open the plan file
          </button>
        ) : null}
        {changed ? <span className="text-muted-foreground">The agent will work from your version.</span> : null}
      </div>
      <textarea
        value={feedback}
        disabled={disabled}
        onChange={(e) => setFeedback(e.target.value)}
        placeholder="What should change? Sent with Keep planning."
        rows={2}
        className="block w-full resize-y rounded-md border border-input bg-transparent p-2 text-[12px] leading-5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      />
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 px-2.5 text-[11.5px]"
          disabled={disabled}
          onClick={() =>
            onRespond({
              decision: "deny",
              ...(feedback.trim()
                ? {
                    message: `The user wants the plan changed before any work starts. Their feedback: ${feedback.trim()}`,
                  }
                : {}),
            })
          }
        >
          Keep planning
        </Button>
        <Button
          type="button"
          size="sm"
          className="h-7 px-3 text-[11.5px]"
          disabled={disabled}
          onClick={() => onRespond({ decision: "allow", ...(changed && edited ? { plan: edited } : {}) })}
        >
          Start on it
        </Button>
      </div>
    </div>
  );
}
