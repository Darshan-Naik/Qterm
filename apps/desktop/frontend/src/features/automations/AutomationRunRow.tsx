import { AlertTriangle, Check, Loader2, Minus, Square } from "lucide-react";
import { InlineMarkdown } from "@/components/markdown/InlineMarkdown";
import { firstMarkdownLine } from "@/lib/inlineMarkdown";
import { cn } from "@/lib/utils";
import { formatRunDuration, formatRunTimestamp, runStatusLabel } from "./format";
import type { AutomationRun } from "./types";

const RUN_TONE: Record<string, string> = {
  running: "text-sky-500",
  completed: "text-emerald-500",
  waiting: "text-amber-500",
  failed: "text-destructive",
  cancelled: "text-amber-500",
};

function RunIcon({ status }: { status: string }) {
  const cls = cn("mt-0.5 size-3.5 shrink-0", RUN_TONE[status] || "text-muted-foreground");
  if (status === "running") return <Loader2 className={cn(cls, "animate-spin")} />;
  if (status === "completed") return <Check className={cls} />;
  if (status === "failed" || status === "waiting") return <AlertTriangle className={cls} />;
  if (status === "cancelled") return <Square className={cls} />;
  return <Minus className={cls} />;
}

/** One run in the history: how it went, when, and the session it ran in. */
export function AutomationRunRow({
  run,
  now,
  selected,
  onSelect,
}: {
  run: AutomationRun;
  now: number;
  selected: boolean;
  onSelect: (sessionId: string) => void;
}) {
  const took = formatRunDuration(run.startedAt, run.endedAt);
  const summary = run.error ? "" : firstMarkdownLine(run.summary);
  return (
    <button
      type="button"
      disabled={!run.sessionId}
      onClick={() => run.sessionId && onSelect(run.sessionId)}
      className={cn(
        "-mx-2 flex items-start gap-3 rounded-md px-2 py-2 text-left transition-colors enabled:hover:bg-muted/40",
        selected && "bg-muted/50"
      )}
    >
      <RunIcon status={run.status} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-center gap-2 text-[12px]">
          <span className={cn("font-medium", RUN_TONE[run.status] || "text-muted-foreground")}>
            {runStatusLabel(run.status)}
          </span>
          {run.trigger === "manual" ? (
            <span className="rounded-[3px] bg-secondary px-1 py-px text-[9.5px] text-muted-foreground">
              manual
            </span>
          ) : null}
        </span>
        {run.error || summary ? (
          <span
            className={cn(
              "line-clamp-2 text-[11.5px] leading-snug",
              run.error ? "text-destructive/90" : "text-muted-foreground"
            )}
          >
            {run.error || <InlineMarkdown text={summary} />}
          </span>
        ) : null}
      </span>
      <span className="flex shrink-0 flex-col items-end gap-0.5 text-[10.5px] tabular-nums text-muted-foreground">
        <span>{formatRunTimestamp(run.scheduledFor || run.startedAt, now)}</span>
        <span className="text-muted-foreground/70">{took ? `took ${took}` : "\u00a0"}</span>
      </span>
    </button>
  );
}
