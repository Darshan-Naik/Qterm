import { useCallback, useMemo, useRef, useState } from "react";
import { ClipboardList, FileText, PencilLine, TriangleAlert } from "lucide-react";
import { ApprovalAnswers, ApprovalCard, EscapeHint, hasHidden, useApprovalCard } from "@/features/approvals";
import { useUI } from "@/store/ui";
import { ChatMarkdown } from "./ChatMarkdown";
import { openChatDiff, openChatFile } from "./chatFileLinks";
import { ChatTimelineContext, NO_CALLS, type ChatTimelineActions } from "./chatTimelineContext";
import type { ChatApproval, ChatApprovalPlan, ChatApprovalResponse } from "./types";

/**
 * A plan the agent wants approved before it starts. It reads as a document,
 * can be edited (the agent then works from the user's version), or sent back
 * with a note, which keeps the agent planning.
 */
export function ChatPlanApprovalCard({
  sessionId,
  approval,
  plan,
  disabled,
  onRespond,
}: {
  sessionId: string;
  approval: ChatApproval;
  plan: ChatApprovalPlan;
  disabled?: boolean;
  onRespond: (resp: ChatApprovalResponse) => void;
}) {
  const cwd = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.cwd || "");
  const projectId = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.projectId || "");
  const onOpenFile = useCallback((path: string) => openChatFile(cwd, path), [cwd]);
  const onOpenDiff = useCallback((path: string) => openChatDiff(projectId, cwd, path), [projectId, cwd]);
  const timelineActions = useMemo<ChatTimelineActions>(
    () => ({
      sessionId,
      cwd,
      projectId,
      disabled: true,
      canRetry: false,
      onOpenFile,
      onOpenDiff,
      waitingCalls: NO_CALLS,
      extensionBlocks: [],
    }),
    [sessionId, cwd, projectId, onOpenFile, onOpenDiff]
  );
  const [edited, setEdited] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const changed = edited !== null && edited !== plan.text;

  const deny = () => {
    const note = feedback.trim();
    onRespond({
      decision: "deny",
      ...(note
        ? { message: `The user wants the plan changed before any work starts. Their feedback: ${note}` }
        : {}),
    });
  };
  const allowRef = useRef<HTMLButtonElement>(null);
  const keys = useApprovalCard(disabled ? null : { deny, focusAllow: () => allowRef.current?.focus() });

  return (
    <ApprovalCard className="gap-2 p-2.5" onEscape={keys?.focusBox}>
      <div className="flex items-center gap-2">
        <ClipboardList className="size-3.5 shrink-0 text-status-waiting" />
        <p className="min-w-0 flex-1 font-medium text-foreground text-sm">The agent has a plan ready</p>
      </div>
      {hasHidden(approval.odd) ? (
        <p className="flex items-center gap-1 text-meta font-medium text-status-waiting">
          <TriangleAlert className="size-3" />
          Hidden characters
        </p>
      ) : null}
      {edited !== null ? (
        <textarea
          autoFocus
          value={edited}
          disabled={disabled}
          onChange={(e) => setEdited(e.target.value)}
          spellCheck={false}
          className="block h-[min(45vh,18rem)] w-full resize-y rounded-md border border-input bg-panel p-3 font-mono text-xs leading-relaxed focus-ring"
        />
      ) : (
        <ChatTimelineContext.Provider value={timelineActions}>
          <div className="max-h-[min(45vh,18rem)] overflow-auto rounded-md border border-border/60 bg-panel p-3 text-sm leading-relaxed">
            <ChatMarkdown source={plan.text} />
          </div>
        </ChatTimelineContext.Provider>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <button
          type="button"
          disabled={disabled}
          onClick={() => setEdited(edited === null ? plan.text : null)}
          className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline focus-ring"
        >
          <PencilLine className="size-3" />
          {edited === null ? "Edit the plan" : changed ? "Discard my edits" : "Stop editing"}
        </button>
        {plan.filePath ? (
          <button
            type="button"
            onClick={() => openChatFile(cwd, plan.filePath!)}
            className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline focus-ring"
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
        className="block w-full resize-y rounded-md border border-input bg-transparent p-2 text-xs leading-5 focus-ring"
      />
      <div className="flex items-center">
        {keys ? <EscapeHint /> : null}
        <ApprovalAnswers
          requestId={approval.id}
          allowLabel="Start on it"
          denyLabel="Keep planning"
          disabled={disabled}
          armed={keys?.armed}
          allowRef={allowRef}
          onDeny={deny}
          onAllow={() => onRespond({ decision: "allow", ...(changed && edited ? { plan: edited } : {}) })}
        />
      </div>
    </ApprovalCard>
  );
}
