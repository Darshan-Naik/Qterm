import { useRef, type KeyboardEvent, type MouseEvent, type Ref } from "react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { ANSWER_GUARD_MS, mayAllowByKey } from "./approvalKeys";
import { useRequestAge } from "./useRequestAge";
import { isOverlayOpen, isWindowFocused } from "./windowState";

type ApprovalAnswersProps = {
  requestId: string;
  allowLabel?: string;
  denyLabel?: string;
  disabled?: boolean;
  /** The message box's keys reach this card right now. */
  armed?: boolean;
  /** It floats over other work, where a click can land on what has only just come up. */
  guardClicks?: boolean;
  allowRef?: Ref<HTMLButtonElement>;
  onDeny: () => void;
  onAllow: () => void;
  /** Allow, and don't ask again for this kind of action in this session. */
  onAlwaysAllow?: () => void;
};

/** Deny, Always allow and Allow, each one click. By key, only once the request could be read. */
export function ApprovalAnswers({
  requestId,
  allowLabel = "Allow",
  denyLabel = "Deny",
  disabled,
  armed,
  guardClicks,
  allowRef,
  onDeny,
  onAllow,
  onAlwaysAllow,
}: ApprovalAnswersProps) {
  const { ageMs, ready } = useRequestAge(requestId);
  const shown = useRef({ id: requestId, at: performance.now() });
  if (shown.current.id !== requestId) shown.current = { id: requestId, at: performance.now() };
  const guarded = (answer: () => void, allows: boolean) => ({
    onClick: (e: MouseEvent) => {
      if (guardClicks && performance.now() - shown.current.at < ANSWER_GUARD_MS) return;
      // A press of the keyboard clicks too, with no click counted.
      if (allows && e.detail === 0 && ageMs() < ANSWER_GUARD_MS) return;
      answer();
    },
    onKeyDown: (e: KeyboardEvent) => {
      if (!allows || (e.key !== "Enter" && e.key !== " ")) return;
      const now = { windowFocused: isWindowFocused(), overlayOpen: isOverlayOpen(), ageMs: ageMs() };
      if (mayAllowByKey(now, e.nativeEvent)) return;
      e.preventDefault();
      e.stopPropagation();
    },
  });
  return (
    <div className="ml-auto flex shrink-0 items-center gap-2">
      <Button type="button" variant="ghost" size="sm" disabled={disabled} {...guarded(onDeny, false)}>
        {denyLabel}
        {armed ? <Kbd className="ml-1.5">⌘⌫</Kbd> : null}
      </Button>
      {onAlwaysAllow ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          title="Allow, and don’t ask again for this in this session"
          {...guarded(onAlwaysAllow, true)}
        >
          Always allow
        </Button>
      ) : null}
      <Button ref={allowRef} type="button" size="sm" disabled={disabled} className="group" {...guarded(onAllow, true)}>
        {allowLabel}
        {armed ? (
          <Kbd className="ml-1.5 border-primary-foreground/30 bg-transparent text-primary-foreground/85">⌘↵</Kbd>
        ) : ready ? (
          <Kbd className="ml-1.5 hidden border-primary-foreground/30 bg-transparent text-primary-foreground/85 group-focus-visible:inline-flex">
            ↵
          </Kbd>
        ) : null}
      </Button>
    </div>
  );
}
