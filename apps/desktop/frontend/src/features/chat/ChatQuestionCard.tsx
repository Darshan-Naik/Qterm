import { useState } from "react";
import { Check, HelpCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ChatApproval, ChatApprovalResponse } from "./types";

/**
 * The agent's multiple-choice questions, one at a time: a row of steps across
 * the top, the question in view with its options, and a last step that shows
 * every answer before they're sent. A single question is answered in place.
 * Number keys pick an option; arrows move between questions.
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
  const [step, setStep] = useState(0);
  const stepped = questions.length > 1;
  const reviewStep = questions.length;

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
    if (stepped) setStep(index + 1);
  };

  const current = step < reviewStep ? questions[step] : null;
  const stepClass = (active: boolean) =>
    cn(
      "flex items-center gap-1 rounded-md px-2 py-1 text-[11px] transition-colors",
      active ? "bg-primary/15 text-foreground" : "text-muted-foreground hover:bg-accent/50 hover:text-foreground"
    );

  return (
    <div
      tabIndex={-1}
      onKeyDown={(e) => {
        if (e.target instanceof HTMLInputElement) return;
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        if (stepped && e.key === "ArrowRight") setStep((n) => Math.min(reviewStep, n + 1));
        else if (stepped && e.key === "ArrowLeft") setStep((n) => Math.max(0, n - 1));
        else if (current && /^[1-9]$/.test(e.key)) {
          const option = current.options[Number(e.key) - 1];
          if (option) pick(step, option.label);
        } else return;
        e.preventDefault();
      }}
      className="mb-2 flex flex-col gap-3 rounded-xl border border-primary/40 bg-card px-3.5 py-3 text-[12.5px] shadow-sm outline-none"
    >
      <div className="flex items-center gap-2">
        <HelpCircle className="size-4 shrink-0 text-primary" />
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
            <p className="text-[10.5px] uppercase tracking-wider text-muted-foreground">{current.header}</p>
          ) : null}
          <p className="whitespace-pre-wrap break-words font-medium text-foreground/90">{current.question}</p>
          {current.multiSelect ? (
            <p className="text-[11px] text-muted-foreground">Choose any that apply.</p>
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
                    "flex items-start gap-2 rounded-md border px-2.5 py-1.5 text-left transition-colors",
                    picked ? "border-primary bg-primary/10" : "border-border/60 hover:bg-accent/50"
                  )}
                >
                  <span className="pt-px tabular-nums text-muted-foreground">{i + 1}</span>
                  <span className="flex min-w-0 flex-col">
                    <span className="text-foreground">{option.label}</span>
                    {option.description ? (
                      <span className="text-[11px] text-muted-foreground">{option.description}</span>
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
                if (e.key !== "Enter" || !isAnswered(current.question)) return;
                e.preventDefault();
                if (stepped) setStep(step + 1);
                else submit();
              }}
              placeholder="Something else…"
              className="rounded-md border border-border/60 bg-transparent px-2.5 py-1.5 placeholder:text-muted-foreground/70 focus-visible:border-primary focus-visible:outline-none"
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
              className="flex flex-col rounded-md border border-border/60 px-2.5 py-1.5 text-left transition-colors hover:bg-accent/50"
            >
              <span className="text-[11px] text-muted-foreground">{q.header || `Question ${i + 1}`}</span>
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
          <span className="text-[11px] tabular-nums text-muted-foreground">
            {current ? `${step + 1} of ${questions.length}` : `${questions.length} questions`}
          </span>
        ) : null}
        <span className="flex-1" />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 px-2.5 text-[11.5px]"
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
            className="h-7 px-2.5 text-[11.5px]"
            onClick={() => setStep(step - 1)}
          >
            Back
          </Button>
        ) : null}
        {stepped && current ? (
          <Button
            type="button"
            size="sm"
            className="h-7 px-3 text-[11.5px]"
            disabled={disabled || !isAnswered(current.question)}
            onClick={() => setStep(step + 1)}
          >
            Next
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            className="h-7 px-3 text-[11.5px]"
            disabled={disabled || !allAnswered}
            onClick={submit}
          >
            {stepped ? "Send answers" : "Answer"}
          </Button>
        )}
      </div>
    </div>
  );
}
