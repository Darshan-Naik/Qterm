import { useRef } from "react";
import { ApprovalAnswers, ApprovalCard, ApprovalView, EscapeHint, useApprovalCard, type ApprovalViewHandle } from "@/features/approvals";
import type { ChatApproval, ChatApprovalResponse } from "./types";

type ChatRequestCardProps = {
  approval: ChatApproval;
  disabled?: boolean;
  floating?: boolean;
  onRespond: (resp: ChatApprovalResponse) => void;
};

/** Something the agent wants to do and has to ask for. */
export function ChatRequestCard({ approval, disabled, floating, onRespond }: ChatRequestCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const allowRef = useRef<HTMLButtonElement>(null);
  const viewRef = useRef<ApprovalViewHandle>(null);
  const deny = () => onRespond({ decision: "deny" });
  const keys = useApprovalCard(
    disabled
      ? null
      : {
          deny,
          // Not on Allow while part of the request hasn't been on screen: each
          // press brings more of it into view first. A click isn't held to that.
          focusAllow: () => {
            cardRef.current?.scrollIntoView({ block: "nearest" });
            if (!viewRef.current?.revealMore()) allowRef.current?.focus();
          },
        }
  );
  return (
    <ApprovalCard cardRef={cardRef} onEscape={keys?.focusBox}>
      <ApprovalView
        approval={approval}
        handleRef={viewRef}
        boxClassName={floating ? "max-h-56" : undefined}
        actions={
          <>
            {keys ? <EscapeHint /> : null}
            <ApprovalAnswers
              requestId={approval.id}
              disabled={disabled}
              armed={keys?.armed}
              guardClicks={floating}
              allowRef={allowRef}
              onDeny={deny}
              onAllow={() => onRespond({ decision: "allow" })}
              onAlwaysAllow={approval.canAlwaysAllow ? () => onRespond({ decision: "allow-always" }) : undefined}
            />
          </>
        }
      />
    </ApprovalCard>
  );
}
