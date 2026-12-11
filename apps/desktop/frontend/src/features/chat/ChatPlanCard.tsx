import { Check, Circle, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ChatItem, ChatPlanStep } from "./types";

export function ChatPlanCard({ item }: { item: ChatItem }) {
  const steps = item.steps || [];
  const done = steps.filter((s) => isDone(s.status)).length;

  return (
    <div className="rounded-lg border border-border/50 bg-muted/10 px-3 py-2.5 text-[12.5px]">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="font-medium text-foreground">{item.name || "Plan"}</p>
        <p className="text-[11px] text-muted-foreground">
          {done}/{steps.length || 0}
        </p>
      </div>
      {steps.length === 0 ? (
        <p className="text-muted-foreground">{item.text || "Waiting for steps…"}</p>
      ) : (
        <ul className="space-y-1.5">
          {steps.map((step) => (
            <li key={step.id} className="flex items-start gap-2">
              <StepIcon status={step.status} />
              <span
                className={cn(
                  "min-w-0 flex-1 leading-snug text-foreground/90",
                  isDone(step.status) && "text-muted-foreground line-through decoration-border"
                )}
              >
                {step.content}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function isDone(status?: string) {
  const s = (status || "").toLowerCase();
  return s === "completed" || s === "done" || s === "cancelled" || s === "canceled";
}

function StepIcon({ status }: { status?: string }) {
  const s = (status || "").toLowerCase();
  if (s === "in_progress" || s === "running") {
    return <Loader2 className="mt-0.5 size-3.5 shrink-0 animate-spin text-sky-500" />;
  }
  if (isDone(status)) {
    return <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />;
  }
  return <Circle className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/70" />;
}

export type { ChatPlanStep };
