import { useState } from "react";
import { ShieldAlert, HelpCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ChatApproval } from "./types";

/** Pinned above the chat composer for live ACP tool permissions & structured questions. */
export function ChatApprovalBanner({
  approval,
  disabled,
  onAnswer,
}: {
  approval: ChatApproval;
  disabled?: boolean;
  onAnswer: (decision: string, answers?: Record<string, string>) => Promise<void> | void;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const hasQuestions = !!(approval.questions && approval.questions.length > 0);

  const submit = async (decision: string, payload?: Record<string, string>) => {
    if (submitting || disabled) return;
    setSubmitting(true);
    try {
      await onAnswer(decision, payload);
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not send response"));
      setSubmitting(false);
    }
  };

  const formattedInput =
    approval.input != null
      ? typeof approval.input === "string"
        ? approval.input
        : JSON.stringify(approval.input, null, 2)
      : "";

  return (
    <div className="mb-2 rounded-xl border border-amber-500/35 bg-card px-3.5 py-3 text-[12.5px] shadow-sm">
      <div className="flex items-start gap-2.5">
        {hasQuestions ? (
          <HelpCircle className="mt-0.5 size-4 shrink-0 text-primary" />
        ) : (
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
        )}
        <div className="min-w-0 flex-1 space-y-2">
          <div>
            <p className="font-medium text-foreground">
              {approval.title || approval.toolName || (hasQuestions ? "Agent question" : "Approval needed")}
            </p>
            {approval.toolName && approval.title && approval.title !== approval.toolName ? (
              <p className="text-[11px] text-muted-foreground">{approval.toolName}</p>
            ) : null}
          </div>

          {formattedInput ? (
            <pre className="max-h-28 overflow-auto whitespace-pre-wrap break-all rounded-md border border-border/60 bg-muted/50 px-2.5 py-1.5 font-mono text-[11px] text-muted-foreground">
              {formattedInput}
            </pre>
          ) : null}

          {hasQuestions ? (
            <div className="space-y-2.5 pt-0.5">
              {approval.questions!.map((q, idx) => {
                const key = q.question || String(idx);
                const selected = answers[key] || "";
                return (
                  <div key={key} className="space-y-1.5">
                    <p className="text-[12px] font-medium text-foreground/90">{q.question}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {q.options.map((opt) => {
                        const active = q.multiSelect
                          ? selected.split(", ").includes(opt.label)
                          : selected === opt.label;
                        return (
                          <button
                            key={opt.label}
                            type="button"
                            disabled={submitting || disabled}
                            onClick={() => {
                              setAnswers((prev) => {
                                if (!q.multiSelect) return { ...prev, [key]: opt.label };
                                const parts = (prev[key] || "")
                                  .split(", ")
                                  .filter(Boolean);
                                const next = parts.includes(opt.label)
                                  ? parts.filter((p) => p !== opt.label)
                                  : [...parts, opt.label];
                                return { ...prev, [key]: next.join(", ") };
                              });
                            }}
                            className={cn(
                              "rounded-md border px-2.5 py-1 text-[11.5px] transition-colors",
                              active
                                ? "border-primary bg-primary/15 text-foreground"
                                : "border-border/70 bg-muted/40 text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                            )}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              <div className="flex items-center justify-end gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2.5 text-[11.5px]"
                  disabled={submitting || disabled}
                  onClick={() => void submit("deny")}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="h-7 px-3 text-[11.5px]"
                  disabled={submitting || disabled}
                  onClick={() => void submit("answer", answers)}
                >
                  Submit
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-end gap-1.5 pt-0.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 px-2.5 text-[11.5px]"
                disabled={submitting || disabled}
                onClick={() => void submit("deny")}
              >
                Deny
              </Button>
              {approval.canAlwaysAllow ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="h-7 px-2.5 text-[11.5px]"
                  disabled={submitting || disabled}
                  onClick={() => void submit("allow-always")}
                >
                  Always allow
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                className="h-7 px-3 text-[11.5px]"
                disabled={submitting || disabled}
                onClick={() => void submit("allow")}
              >
                Allow
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
