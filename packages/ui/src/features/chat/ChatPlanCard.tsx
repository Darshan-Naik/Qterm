import { CheckCircle2, ChevronDown, ChevronRight, Circle, MinusCircle, XCircle } from "lucide-react";
import { Reveal } from "@/components/ui/reveal";
import { cn } from "@/lib/utils";
import { extractPlanSteps, normalizePlanStatus, summarizePlan, type NormalizedPlanStatus } from "./planSteps";
import type { ChatItem, ChatPlanStep } from "./types";
import { useKeptOpen } from "./useKeptOpen";

export function ChatPlanCard({
  item,
  steps: explicitSteps,
  docked = false,
  live = false,
  className,
}: {
  item: ChatItem;
  steps?: ChatPlanStep[];
  docked?: boolean;
  /** The agent is at work: only then does the step in hand move. */
  live?: boolean;
  className?: string;
}) {
  const steps = explicitSteps ?? extractPlanSteps(item);
  const { done, total, activeStep, allDone } = summarizePlan(steps);
  const [open, setOpen] = useKeptOpen(item.id);

  if (steps.length === 0) {
    if (docked) return null;
    return (
      <div
        className={cn(
          "rounded-xl border border-border/60 bg-rail/60 px-3.5 py-2.5 text-sm text-muted-foreground",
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
        !open && "hover:border-border hover:bg-rail/80",
        docked && "shadow-xs",
        className
      )}
      role="region"
      aria-label={item.name || "Task plan"}
    >
      <Reveal open={!open}>
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-expanded={false}
          className="focus-ring-inset rounded-xl flex w-full items-center gap-2.5 px-3.5 py-2 text-left"
        >
          <StepStatusIcon status={summaryStatus} live={live} />
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-sm leading-snug",
              summaryStatus === "in_progress"
                ? "font-medium text-foreground"
                : summaryStatus === "done"
                  ? "text-muted-foreground"
                  : "text-foreground/90"
            )}
          >
            {summaryText}
          </span>
          <span className="shrink-0 text-meta tabular-nums text-muted-foreground">
            {done}/{total}
          </span>
          <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/70" />
        </button>
      </Reveal>
      <Reveal open={open}>
        <div className="relative px-3.5 py-2.5">
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-expanded={true}
            aria-label="Collapse task list"
            title="Collapse task list"
            className="focus-ring-inset absolute right-2 top-2 flex items-center gap-1 rounded-md px-1.5 py-0.5 text-meta tabular-nums text-muted-foreground/75 opacity-0 transition-opacity hover:bg-hover hover:text-foreground focus-visible:opacity-100 group-hover/plan:opacity-100 pointer-coarse:opacity-100"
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
                  <StepStatusIcon status={status} live={live} />
                  <span
                    className={cn(
                      "min-w-0 flex-1 text-sm leading-snug",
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

function StepStatusIcon({ status, live }: { status: NormalizedPlanStatus; live: boolean }) {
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
        aria-label={live ? "In progress" : "Stopped here"}
      >
        <svg viewBox="0 0 16 16" className={cn("size-3.5", live && "animate-pulse")} aria-hidden>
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
        className="mt-[2px] size-4 shrink-0 text-muted-foreground/70"
        strokeWidth={1.6}
        aria-label="Skipped"
      />
    );
  }
  return (
    <Circle
      className="mt-[2px] size-4 shrink-0 text-muted-foreground/70"
      strokeWidth={1.6}
      aria-label="Pending"
    />
  );
}

export type { ChatPlanStep };
