import { useContext, useRef, useState } from "react";
import { toast } from "sonner";
import { ApprovalKeysContext } from "@/features/approvals";
import { ChatMcpFormCard } from "./ChatMcpFormCard";
import { ChatPlanApprovalCard } from "./ChatPlanApprovalCard";
import { ChatQuestionCard } from "./ChatQuestionCard";
import { ChatRequestCard } from "./ChatRequestCard";
import { asRecord } from "./toolInput";
import type { ChatApproval, ChatApprovalPlan, ChatApprovalResponse } from "./types";

type ChatApprovalBannerProps = {
  approval: ChatApproval;
  sessionId?: string;
  disabled?: boolean;
  /** In a small window over other work. */
  floating?: boolean;
  onRespond: (resp: ChatApprovalResponse) => Promise<void> | void;
};

/** A plan, whether the agent sent it as one or only in the request's input. */
function planOf(approval: ChatApproval): ChatApprovalPlan | undefined {
  if (approval.plan?.text) return approval.plan;
  const input = asRecord(approval.input);
  if (typeof input.plan !== "string" || !input.plan.trim()) return undefined;
  return {
    text: input.plan,
    filePath: typeof input.planFilePath === "string" ? input.planFilePath : undefined,
  };
}

/** What the agent's turn is stopped on: a permission, a plan, questions, or a tool server's form. */
export function ChatApprovalBanner({ approval, sessionId = "", disabled, floating, onRespond }: ChatApprovalBannerProps) {
  const [submitting, setSubmitting] = useState(false);
  const answered = useRef(false);
  const keys = useContext(ApprovalKeysContext);

  const respond = async (resp: ChatApprovalResponse) => {
    if (answered.current || disabled) return;
    answered.current = true;
    setSubmitting(true);
    // The card goes with the answer. Focus left on it would fall to the page.
    keys?.focusBox();
    try {
      await onRespond(resp);
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not send the answer"));
      answered.current = false;
      setSubmitting(false);
    }
  };
  const card = { approval, disabled: submitting || disabled, onRespond: (r: ChatApprovalResponse) => void respond(r) };

  if (approval.questions?.length) return <ChatQuestionCard {...card} />;
  if (approval.form) return <ChatMcpFormCard {...card} form={approval.form} />;
  const plan = planOf(approval);
  if (plan) return <ChatPlanApprovalCard {...card} sessionId={sessionId} plan={plan} />;
  return <ChatRequestCard {...card} floating={floating} />;
}
