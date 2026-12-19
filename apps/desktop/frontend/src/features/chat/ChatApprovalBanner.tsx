import { useState } from "react";
import { ChevronRight, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Reveal } from "@/components/ui/reveal";
import { cn } from "@/lib/utils";
import { ChatMcpFormCard } from "./ChatMcpFormCard";
import { ChatPlanApprovalCard } from "./ChatPlanApprovalCard";
import { ChatQuestionCard } from "./ChatQuestionCard";
import { ChatToolInput } from "./ChatToolInput";
import { asRecord } from "./toolInput";
import type { ChatApproval, ChatApprovalPlan, ChatApprovalResponse } from "./types";

// A plan sent only in the request's input (older backends) still reads as a plan.
function planOf(approval: ChatApproval): ChatApprovalPlan | undefined {
  if (approval.plan?.text) return approval.plan;
  const input = asRecord(approval.input);
  if (typeof input.plan === "string" && input.plan.trim()) {
    return {
      text: input.plan,
      filePath: typeof input.planFilePath === "string" ? input.planFilePath : undefined,
    };
  }
  return undefined;
}

/**
 * Pinned above the composer: a decision the agent's turn is paused on. A
 * permission, a plan to approve, questions to answer, or a tool server's form.
 */
export function ChatApprovalBanner({
  approval,
  sessionId = "",
  disabled,
  onAnswer,
  onRespond,
}: {
  approval: ChatApproval;
  sessionId?: string;
  disabled?: boolean;
  /** Decision and answers only. */
  onAnswer?: (decision: string, answers?: Record<string, string>) => Promise<void> | void;
  /** The full answer: an edited plan, form values, or a note on deny. */
  onRespond?: (resp: ChatApprovalResponse) => Promise<void> | void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const respond = async (resp: ChatApprovalResponse) => {
    if (submitting || disabled) return;
    setSubmitting(true);
    try {
      if (onRespond) await onRespond(resp);
      else await onAnswer?.(resp.decision, resp.answers);
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not send response"));
      setSubmitting(false);
    }
  };
  const busy = submitting || disabled;

  if (approval.questions?.length) {
    return <ChatQuestionCard approval={approval} disabled={busy} onRespond={(r) => void respond(r)} />;
  }
  if (approval.form) {
    return (
      <ChatMcpFormCard
        approval={approval}
        form={approval.form}
        disabled={busy}
        onRespond={(r) => void respond(r)}
      />
    );
  }
  const plan = planOf(approval);
  if (plan) {
    return (
      <ChatPlanApprovalCard
        sessionId={sessionId}
        plan={plan}
        disabled={busy}
        onRespond={(r) => void respond(r)}
      />
    );
  }

  const hasInput = approval.input !== undefined && approval.input !== null;
  return (
    <div className="mb-2 rounded-xl border border-status-waiting/50 bg-card px-3.5 py-3 text-[12.5px] shadow-sm">
      <div className="flex items-start gap-2.5">
        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-status-waiting" />
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <p className="text-[11px] text-muted-foreground">The agent wants to</p>
            <p className="break-words font-mono text-[12px] text-foreground">
              {approval.title || approval.toolName || "Approval needed"}
            </p>
            {approval.reason ? (
              <p className="mt-1 text-[11.5px] text-muted-foreground">{approval.reason}</p>
            ) : null}
          </div>

          {hasInput ? (
            <div>
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                aria-expanded={expanded}
                className="inline-flex items-center gap-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground"
              >
                <ChevronRight className={cn("size-3 transition-transform", expanded && "rotate-90")} />
                Details
              </button>
              <Reveal open={expanded} className="pt-1">
                <div className="max-h-72 overflow-auto rounded-md border border-border/60 bg-panel py-1">
                  <ChatToolInput input={approval.input} />
                </div>
              </Reveal>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-1.5 pt-0.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2.5 text-[11.5px]"
              disabled={busy}
              onClick={() => void respond({ decision: "deny" })}
            >
              Deny
            </Button>
            {approval.canAlwaysAllow ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="h-7 px-2.5 text-[11.5px]"
                disabled={busy}
                onClick={() => void respond({ decision: "allow-always" })}
              >
                Always allow
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              className="h-7 px-3 text-[11.5px]"
              disabled={busy}
              onClick={() => void respond({ decision: "allow" })}
            >
              Allow
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
