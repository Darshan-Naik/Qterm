import { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, Circle, MinusCircle, XCircle } from "lucide-react";
import { Reveal } from "@/components/ui/reveal";
import { cn } from "@/lib/utils";
import { extractPlanSteps, normalizePlanStatus, summarizePlan, type NormalizedPlanStatus } from "./planSteps";
import type { ChatItem, ChatPlanStep } from "./types";

export function ChatPlanCard({
  item,
  steps: explicitSteps,
  docked = false,
  className,
}: {
  item: ChatItem;
  steps?: ChatPlanStep[];
  docked?: boolean;
  className?: string;
}) {
  const steps = explicitSteps ?? extractPlanSteps(item);
  const { done, total, activeStep, allDone } = summarizePlan(steps);
  const [collapsed, setCollapsed] = useState(false);

  if (steps.length === 0) {
    if (docked) return null;
    return (
      <div
        className={cn(
          "rounded-xl border border-border/60 bg-rail/60 px-3.5 py-2.5 text-[12.5px] text-muted-foreground",
          className
        )}
      >
        {item.text || "Waiting for tasks…"}
      </div>
    );
  }

  const nextPending = steps.find((s) => normalizePlanStatus(s.status) === "pending");
  const summaryText = activeStep
    ? activeStep.content
    : allDone
      ? `All ${total} ${total === 1 ? "task" : "tasks"} completed`
      : nextPending?.content || item.name || "Tasks";
  const summaryStatus: NormalizedPlanStatus = activeStep
    ? "in_progress"
    : allDone
      ? "done"
      : "pending";

  // One card that folds between its summary line and the full list.
  return (
    <div
      className={cn(
        "group/plan relative rounded-xl border border-border/60 bg-rail/60 transition-colors",
        collapsed && "hover:border-border hover:bg-rail/80",
        docked && "shadow-xs",
        className
      )}
      role="region"
      aria-label={item.name || "Task plan"}
    >
      <Reveal open={collapsed}>
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          aria-expanded={false}
          className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left"
        >
          <StepStatusIcon status={summaryStatus} />
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-[13px] leading-snug",
              summaryStatus === "in_progress"
                ? "font-medium text-foreground"
                : summaryStatus === "done"
                  ? "text-muted-foreground"
                  : "text-foreground/90"
            )}
          >
            {summaryText}
          </span>
          <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground">
            {done}/{total}
          </span>
          <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/70" />
        </button>
      </Reveal>
      <Reveal open={!collapsed}>
        <div className="relative px-3.5 py-2.5">
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            aria-expanded={true}
            aria-label="Collapse task list"
            title="Collapse task list"
            className="absolute right-2 top-2 flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] tabular-nums text-muted-foreground/75 opacity-0 transition-opacity hover:bg-muted/60 hover:text-foreground focus-visible:opacity-100 group-hover/plan:opacity-100"
          >
            <span>
              {done}/{total}
            </span>
            <ChevronDown className="size-3" />
          </button>

          <ul className={cn("space-y-2", docked && "max-h-[34vh] overflow-y-auto")}>
            {steps.map((step) => {
              const status = normalizePlanStatus(step.status);
              return (
                <li key={step.id} className="flex items-start gap-2.5 pr-10">
                  <StepStatusIcon status={status} />
                  <span
                    className={cn(
                      "min-w-0 flex-1 text-[13px] leading-snug",
                      status === "done" && "text-muted-foreground",
                      status === "in_progress" && "font-medium text-foreground",
                      status === "pending" && "text-foreground/90",
                      status === "failed" && "text-destructive/90",
                      status === "skipped" && "text-muted-foreground/70 line-through decoration-muted-foreground/30"
                    )}
                  >
                    {step.content}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </Reveal>
    </div>
  );
}

function StepStatusIcon({ status }: { status: NormalizedPlanStatus }) {
  if (status === "done") {
    return (
      <CheckCircle2
        className="mt-[2px] size-4 shrink-0 text-muted-foreground/80"
        strokeWidth={1.6}
        aria-label="Done"
      />
    );
  }
  if (status === "in_progress") {
    return (
      <span
        className="mt-[2px] inline-flex size-4 shrink-0 items-center justify-center text-muted-foreground"
        aria-label="In progress"
      >
        <svg viewBox="0 0 16 16" className="size-3.5 animate-pulse" aria-hidden>
          <rect
            x="4.25"
            y="3.25"
            width="2.5"
            height="9.5"
            rx="0.75"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.25"
          />
          <rect
            x="9.25"
            y="3.25"
            width="2.5"
            height="9.5"
            rx="0.75"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.25"
          />
        </svg>
      </span>
    );
  }
  if (status === "failed") {
    return (
      <XCircle
        className="mt-[2px] size-4 shrink-0 text-destructive/90"
        strokeWidth={1.6}
        aria-label="Failed"
      />
    );
  }
  if (status === "skipped") {
    return (
      <MinusCircle
        className="mt-[2px] size-4 shrink-0 text-muted-foreground/50"
        strokeWidth={1.6}
        aria-label="Skipped"
      />
    );
  }
  return (
    <Circle
      className="mt-[2px] size-4 shrink-0 text-muted-foreground/55"
      strokeWidth={1.6}
      aria-label="Pending"
    />
  );
}

export type { ChatPlanStep };
