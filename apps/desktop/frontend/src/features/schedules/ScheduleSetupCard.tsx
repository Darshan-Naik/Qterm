import type { ReactNode } from "react";
import { MODE_LOOKS } from "@/features/chat/composer/modeLooks";
import { effortLabel } from "@/features/chat/composer/effortLabel";
import type { ModeId } from "@/lib/permissionModes";
import { cn } from "@/lib/utils";
import { formatRunTimestamp } from "./format";
import { NOTIFY_LABELS, SESSION_MODE_LABELS } from "./options";
import type { Schedule } from "./types";

/** How a schedule is set up, in what its runs will really use. */
export function ScheduleSetupCard({ schedule, now }: { schedule: Schedule; now: number }) {
  const runs = schedule.runsWith;
  const mode = runs?.permissionMode ? MODE_LOOKS[runs.permissionMode as ModeId] : undefined;
  const agent = [runs?.agentName || "Default agent", runs?.modelLabel, runs?.effort && effortLabel(runs.effort)];
  const stops =
    schedule.timing.kind === "once"
      ? "After its run"
      : schedule.expiresAt
        ? formatRunTimestamp(schedule.expiresAt, now)
        : "Never";
  const rows: [string, ReactNode][] = [
    ["Runs in", SESSION_MODE_LABELS[schedule.sessionMode] || schedule.sessionMode],
    ["Agent", agent.filter(Boolean).join(" · ")],
    ...(mode
      ? [
          [
            "Runs with",
            <span className={cn("inline-flex items-center gap-1 font-medium", mode.tone)} title={mode.hint}>
              <mode.Icon className="size-3.5 shrink-0" />
              {mode.label}
            </span>,
          ] as [string, ReactNode],
        ]
      : []),
    ["Notifies you", NOTIFY_LABELS[schedule.notify] || schedule.notify],
    ["Stops", stops],
    ["Created", `${formatRunTimestamp(schedule.createdAt, now)}${schedule.createdBy === "agent" ? ", by the agent" : ""}`],
  ];
  return (
    <dl className="flex-1 divide-y divide-border/40 rounded-lg border border-border/60 bg-card/40">
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between gap-4 px-4 py-2 text-xs">
          <dt className="shrink-0 text-muted-foreground">{label}</dt>
          <dd className="min-w-0 text-right text-foreground/90">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
