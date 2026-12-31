import { AlertTriangle, Check, Loader2, Minus, Square } from "lucide-react";
import { InlineMarkdown } from "@/components/markdown/InlineMarkdown";
import { firstMarkdownLine } from "@/lib/inlineMarkdown";
import { cn } from "@/lib/utils";
import { formatClock12, formatRunDuration, formatRunTimestamp, runStatusLabel } from "./format";
import { isStarted, saysSomething } from "./runHistory";
import type { ScheduleRun } from "./types";

const LOOKS: Record<string, { Icon: typeof Check; tone: string }> = {
  running: { Icon: Loader2, tone: "text-status-running" },
  completed: { Icon: Check, tone: "text-status-success" },
  waiting: { Icon: AlertTriangle, tone: "text-status-waiting" },
  failed: { Icon: AlertTriangle, tone: "text-destructive" },
  cancelled: { Icon: Square, tone: "text-status-waiting" },
};
const QUIET = { Icon: Minus, tone: "text-muted-foreground" };

type ScheduleRunRowProps = {
  run: ScheduleRun;
  now: number;
  selected: boolean;
  onSelect: (sessionId: string) => void;
};

/** One run in the history: what it came to and when. Picked, its session shows beside the page. */
export function ScheduleRunRow({ run, now, selected, onSelect }: ScheduleRunRowProps) {
  const { Icon, tone } = LOOKS[run.status] ?? QUIET;
  const line = firstMarkdownLine(run.summary);
  const summary = saysSomething(line) ? line : "";
  const done = run.status === "completed";
  const due = run.scheduledFor || run.startedAt;
  return (
    <button
      type="button"
      disabled={!run.sessionId}
      onClick={() => run.sessionId && onSelect(run.sessionId)}
      title={run.sessionId ? "Show the session this ran in" : undefined}
      aria-pressed={run.sessionId ? selected : undefined}
      className={cn(
        "flex w-full items-start gap-3 px-4 py-2.5 text-left transition-colors focus-ring-inset enabled:hover:bg-hover",
        selected && "bg-accent"
      )}
    >
      <Icon
        aria-label={runStatusLabel(run.status)}
        className={cn("mt-[3px] size-3.5 shrink-0", tone, run.status === "running" && "animate-spin")}
      />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm leading-normal">
        {/* The tick already says it finished; anything else is worth the words. */}
        {!done || (!summary && !run.error) ? (
          <span className={done ? "text-muted-foreground" : cn("font-medium", tone)}>{runStatusLabel(run.status)}</span>
        ) : null}
        {run.error ? (
          <span className="line-clamp-2 text-destructive/90">{run.error}</span>
        ) : summary ? (
          <span className="line-clamp-2 text-foreground/85">
            <InlineMarkdown text={summary} />
          </span>
        ) : null}
      </span>
      {run.trigger === "manual" ? (
        <span className="mt-0.5 shrink-0 rounded-sm bg-secondary px-1.5 py-px text-micro text-muted-foreground">manual</span>
      ) : null}
      <span className="mt-px flex shrink-0 items-baseline text-meta tabular-nums text-muted-foreground">
        <span className="w-14 text-right text-muted-foreground/70">
          {isStarted(run) ? formatRunDuration(run.startedAt, run.endedAt) : ""}
        </span>
        <span className="w-[72px] text-right" title={formatRunTimestamp(due, now)}>
          {formatClock12(due)}
        </span>
      </span>
    </button>
  );
}
