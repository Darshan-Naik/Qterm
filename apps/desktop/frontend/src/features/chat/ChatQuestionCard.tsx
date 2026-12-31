import { useEffect, useRef, useState } from "react";
import { Check, HelpCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import {
  ANSWER_GUARD_MS,
  ApprovalCard,
  isOverlayOpen,
  isWindowFocused,
  useApprovalCard,
  EscapeHint,
  useRequestAge,
} from "@/features/approvals";
import { cn } from "@/lib/utils";
import type { ChatApproval, ChatApprovalResponse } from "./types";

/**
 * The agent's multiple-choice questions, one at a time: a row of steps across
 * the top, the question in view with its options, and a last step that shows
 * every answer before they're sent. A single question is answered in place.
 * Number keys pick an option, arrows move between questions and Return goes on.
 */
export function ChatQuestionCard({
  approval,
  disabled,
  onRespond,
}: {
  approval: ChatApproval;
  disabled?: boolean;
  onRespond: (resp: ChatApprovalResponse) => void;
}) {
  const questions = approval.questions ?? [];
  const [chosen, setChosen] = useState<Record<string, string[]>>({});
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [step, setStepState] = useState(0);
  const keys = useApprovalCard(null);
  const { ageMs, ready } = useRequestAge(approval.id);
  const stepped = questions.length > 1;
  const reviewStep = questions.length;
  // Return sends from the review only when answering the last question brought
  // it up. Come to any other way, it is for looking: sending takes the button.
  const [sendOnReturn, setSendOnReturn] = useState(false);
  const setStep = (next: number, answered = false) => {
    setStepState(next);
    setSendOnReturn(answered && next === reviewStep);
  };
  // A step's own buttons go when it changes, and the focus with them: it stays
  // on the card, so the keys still reach it.
  const cardRef = useRef<HTMLDivElement>(null);
  const shownStep = useRef(step);
  useEffect(() => {
    if (shownStep.current === step) return;
    shownStep.current = step;
    if (!document.activeElement || document.activeElement === document.body) {
      cardRef.current?.focus({ preventScroll: true });
    }
  }, [step]);

  const answerTo = (q: string) =>
    [...(chosen[q] ?? []), typed[q]?.trim() ?? ""].filter(Boolean).join(", ");
  const isAnswered = (q: string) => answerTo(q).length > 0;
  const allAnswered = questions.every((q) => isAnswered(q.question));

  const submit = () =>
    onRespond({
      decision: "answer",
      answers: Object.fromEntries(questions.map((q) => [q.question, answerTo(q.question)])),
    });

  const pick = (index: number, label: string) => {
    const q = questions[index];
    if (q.multiSelect) {
      setChosen((cur) => {
        const picked = cur[q.question] ?? [];
        return {
          ...cur,
          [q.question]: picked.includes(label) ? picked.filter((l) => l !== label) : [...picked, label],
        };
      });
      return;
    }
    // One answer only: the option replaces anything typed, and moves on.
    setChosen((cur) => ({ ...cur, [q.question]: [label] }));
    setTyped((cur) => ({ ...cur, [q.question]: "" }));
    if (stepped) setStep(index + 1, true);
  };

  const current = step < reviewStep ? questions[step] : null;
  /** Return: the next step, or the answers sent once they are all there. */
  const goOn = () => {
    if (current && !isAnswered(current.question)) return;
    if (stepped && current) setStep(step + 1, true);
    else if (allAnswered && (!stepped || sendOnReturn)) submit();
  };
  const returnKey = ready ? (
    <Kbd className="ml-1.5 border-primary-foreground/30 bg-transparent text-primary-foreground/85">↵</Kbd>
  ) : null;
  const stepClass = (active: boolean) =>
    cn(
      "flex items-center gap-1 rounded-md px-2 py-1 text-meta transition-colors focus-ring",
      active ? "bg-primary/15 text-foreground" : "text-muted-foreground hover:bg-hover hover:text-foreground"
    );

  return (
    <ApprovalCard
      cardRef={cardRef}
      className="gap-2.5 p-2.5"
      onEscape={keys?.focusBox}
      onKeyDown={(e) => {
        if (disabled || isOverlayOpen() || !isWindowFocused()) return;
        if (e.target instanceof HTMLInputElement) return;
        if (e.metaKey || e.ctrlKey || e.altKey || e.nativeEvent.isComposing) return;
        if (stepped && e.key === "ArrowRight") setStep(Math.min(reviewStep, step + 1));
        else if (stepped && e.key === "ArrowLeft") setStep(Math.max(0, step - 1));
        else if (current && /^[1-9]$/.test(e.key)) {
          const option = current.options[Number(e.key) - 1];
          if (option) pick(step, option.label);
        } else if (e.key === "Enter" && !e.shiftKey && !e.repeat && ageMs() >= ANSWER_GUARD_MS) {
          // Return on a button is that button's; only an option already picked
          // passes it on, as "and go on".
          const button = (e.target as Element).closest("button");
          if (button && button.getAttribute("aria-pressed") !== "true") return;
          goOn();
        } else return;
        e.preventDefault();
      }}
    >
      <div className="flex items-center gap-2">
        <HelpCircle className="size-3.5 shrink-0 text-status-waiting" />
        <p className="min-w-0 flex-1 truncate font-medium text-foreground">
          {approval.title || "The agent has a question"}
        </p>
      </div>

      {stepped ? (
        <div className="flex flex-wrap items-center gap-1">
          {questions.map((q, i) => (
            <button
              key={q.question}
              type="button"
              onClick={() => setStep(i)}
              aria-current={i === step ? "step" : undefined}
              className={stepClass(i === step)}
            >
              {isAnswered(q.question) ? (
                <Check className="size-3 text-status-success" />
              ) : (
                <span className="tabular-nums opacity-70">{i + 1}</span>
              )}
              <span className="max-w-[10rem] truncate">{q.header || `Question ${i + 1}`}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => setStep(reviewStep)}
            aria-current={step === reviewStep ? "step" : undefined}
            className={stepClass(step === reviewStep)}
          >
            Review
          </button>
        </div>
      ) : null}

      {current ? (
        <div key={current.question} className="flex flex-col gap-1.5">
          {!stepped && current.header ? (
            <p className="text-meta uppercase tracking-wider text-muted-foreground">{current.header}</p>
          ) : null}
          <p className="whitespace-pre-wrap break-words font-medium text-foreground/90">{current.question}</p>
          {current.multiSelect ? (
            <p className="text-meta text-muted-foreground">Choose any that apply.</p>
          ) : null}
          <div className="flex flex-col gap-1">
            {current.options.map((option, i) => {
              const picked = chosen[current.question]?.includes(option.label) ?? false;
              return (
                <button
                  key={option.label}
                  type="button"
                  disabled={disabled}
                  onClick={() => pick(step, option.label)}
                  aria-pressed={picked}
                  className={cn(
                    "focus-ring flex items-start gap-2 rounded-md border px-2.5 py-1.5 text-left transition-colors",
                    picked ? "border-primary bg-primary/10" : "border-border/60 hover:bg-hover"
                  )}
                >
                  <span className="pt-px tabular-nums text-muted-foreground">{i + 1}</span>
                  <span className="flex min-w-0 flex-col">
                    <span className="text-foreground">{option.label}</span>
                    {option.description ? (
                      <span className="text-meta text-muted-foreground">{option.description}</span>
                    ) : null}
                  </span>
                </button>
              );
            })}
            <input
              value={typed[current.question] ?? ""}
              disabled={disabled}
              onChange={(e) => {
                const value = e.target.value;
                setTyped((all) => ({ ...all, [current.question]: value }));
                if (!current.multiSelect && value.trim()) {
                  setChosen((all) => ({ ...all, [current.question]: [] }));
                }
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || e.shiftKey || e.repeat || e.nativeEvent.isComposing) return;
                e.preventDefault();
                if (ageMs() >= ANSWER_GUARD_MS) goOn();
              }}
              placeholder="Something else…"
              className="rounded-md border border-input bg-transparent px-2.5 py-1.5 placeholder:text-muted-foreground/70 focus-ring"
            />
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          <p className="font-medium">Review your answers</p>
          {questions.map((q, i) => (
            <button
              key={q.question}
              type="button"
              onClick={() => setStep(i)}
              className="focus-ring flex flex-col rounded-md border border-border/60 px-2.5 py-1.5 text-left transition-colors hover:bg-hover"
            >
              <span className="text-meta text-muted-foreground">{q.header || `Question ${i + 1}`}</span>
              {isAnswered(q.question) ? (
                <span className="break-words">{answerTo(q.question)}</span>
              ) : (
                <span className="text-status-waiting">Not answered yet</span>
              )}
            </button>
          ))}
        </div>
      )}

      <div className="flex items-center gap-2">
        {stepped ? (
          <span className="text-meta tabular-nums text-muted-foreground">
            {current ? `${step + 1} of ${questions.length}` : `${questions.length} questions`}
          </span>
        ) : null}
        {keys ? <EscapeHint /> : null}
        <span className="flex-1" />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={disabled}
          onClick={() => onRespond({ decision: "deny", message: "The user chose not to answer." })}
        >
          Skip
        </Button>
        {stepped && step > 0 ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setStep(step - 1)}
          >
            Back
          </Button>
        ) : null}
        {stepped && current ? (
          <Button
            type="button"
            size="sm"
            disabled={disabled || !isAnswered(current.question)}
            onClick={() => setStep(step + 1, true)}
          >
            Next
            {isAnswered(current.question) ? returnKey : null}
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            disabled={disabled || !allAnswered}
            onClick={submit}
          >
            {stepped ? "Send answers" : "Answer"}
            {allAnswered && (!stepped || sendOnReturn) ? returnKey : null}
          </Button>
        )}
      </div>
    </ApprovalCard>
  );
}
