import { useMemo, useState } from "react";
import { CircleDashed } from "lucide-react";
import { Segmented } from "@/components/ui/segmented";
import { ScheduleRunRow } from "./ScheduleRunRow";
import { ScheduleSectionLabel } from "./ScheduleSectionLabel";
import { isProblem, runsByDay } from "./runHistory";
import type { ScheduleRun } from "./types";

type RunFilter = "all" | "problems";

type ScheduleRunsProps = {
  runs: ScheduleRun[];
  problems: number;
  now: number;
  /** What it says before there is a run. */
  empty: string;
  selectedSessionId: string | null;
  onSelect: (sessionId: string) => void;
};

/** Every run kept, by day, or only those that need a look. */
export function ScheduleRuns({ runs, problems, now, empty, selectedSessionId, onSelect }: ScheduleRunsProps) {
  const [filter, setFilter] = useState<RunFilter>("all");
  const days = useMemo(() => runsByDay(filter === "all" ? runs : runs.filter(isProblem), now), [runs, filter, now]);
  return (
    <section className="flex flex-col gap-2">
      <div className="flex min-h-7 items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <ScheduleSectionLabel>Runs</ScheduleSectionLabel>
          <span className="text-meta tabular-nums text-muted-foreground/70">{runs.length}</span>
        </div>
        {problems > 0 ? (
          <Segmented<RunFilter>
            label="Show"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: "All" },
              { value: "problems", label: `Needs a look · ${problems}` },
            ]}
          />
        ) : null}
      </div>
      <div className="overflow-hidden rounded-lg border border-border/60 bg-card/40">
        {days.length === 0 ? (
          <p className="flex items-center gap-2 px-4 py-3 text-xs text-muted-foreground">
            <CircleDashed className="size-3.5" />
            {runs.length > 0 ? "Nothing needs a look." : empty}
          </p>
        ) : (
          days.map(({ day, runs }) => (
            <div key={day} className="border-border/60 not-first:border-t">
              <div className="border-b border-border/40 bg-muted/30 px-4 py-1.5 text-meta font-medium text-muted-foreground">
                {day}
              </div>
              <div className="divide-y divide-border/40">
                {runs.map((run) => (
                  <ScheduleRunRow
                    key={run.id}
                    run={run}
                    now={now}
                    selected={!!run.sessionId && run.sessionId === selectedSessionId}
                    onSelect={onSelect}
                  />
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </section>
  );
}
