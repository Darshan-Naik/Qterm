import type { KeyboardEvent, ReactNode, Ref } from "react";
import { cn } from "@/lib/utils";
import { escapesToBox } from "./approvalKeys";
import { isOverlayOpen } from "./windowState";

type ApprovalCardProps = {
  children: ReactNode;
  className?: string;
  cardRef?: Ref<HTMLDivElement>;
  /** Escape: back to the message box. */
  onEscape?: () => void;
  onKeyDown?: (e: KeyboardEvent<HTMLDivElement>) => void;
};

/** The card around whatever the agent is stopped on. It takes focus, so its keys work after a click anywhere on it. */
export function ApprovalCard({ children, className, cardRef, onEscape, onKeyDown }: ApprovalCardProps) {
  return (
    <div
      ref={cardRef}
      data-chat="approval-card"
      tabIndex={-1}
      onKeyDown={(e) => {
        if (onEscape && escapesToBox(isOverlayOpen(), e.nativeEvent)) {
          e.preventDefault();
          e.stopPropagation();
          onEscape();
          return;
        }
        onKeyDown?.(e);
      }}
      className={cn(
        "group/approval mb-2 flex flex-col rounded-lg border border-status-waiting/30 bg-card/40 p-2 text-xs focus-ring",
        className
      )}
    >
      {children}
    </div>
  );
}
