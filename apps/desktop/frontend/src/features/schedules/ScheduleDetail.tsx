import { useEffect, useMemo, useState } from "react";
import { Archive, Copy, Pause, Pencil, Play, Square, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  CancelAutomationRun,
  DeleteAutomation,
  RunAutomationNow,
  SetAutomationArchived,
  SetAutomationEnabled,
} from "../../../wailsjs/go/main/App";
import { Button } from "@/components/ui/button";
import { closeWorkspaceTab } from "@/lib/openWorkspaceTab";
import { automationTabId } from "@/lib/workspaceTabs";
import { confirm } from "@/lib/confirm";
import { cn } from "@/lib/utils";
import { invalidateAutomations } from "@/queries";
import { AutomationEditorDialog } from "./AutomationEditorDialog";
import { AutomationRunRow } from "./AutomationRunRow";
import { AutomationStat } from "./AutomationStat";
import { formatNextRun, formatRunTimestamp, isAutomationRunning, runStatusLabel, scheduleLabel } from "./format";
import type { Automation, AutomationRun } from "./types";

type RunFilter = "all" | "problems";

const fail = (fallback: string) => (e: unknown) =>
  toast.error(String((e as { message?: string })?.message || e || fallback));

/** A run that didn't simply finish: what "Needs a look" narrows to. */
const isProblem = (run: AutomationRun) => run.status !== "completed" && run.status !== "running";
const isStarted = (run: AutomationRun) => run.status !== "skipped-busy" && run.status !== "missed";

const SESSION_MODE: Record<string, string> = {
  same: "One session, continued",
  fresh: "A new session each run",
};
const NOTIFY: Record<string, string> = {
  always: "After every run",
  "on-alert": "When the agent raises something",
  never: "Never",
};

function SectionLabel({ children }: { children: string }) {
  return (
    <div className="text-[10.5px] font-medium uppercase tracking-wider text-muted-foreground">
      {children}
    </div>
  );
}

/** One automation in full: controls, stats, prompt, setup and every run kept. */
export function AutomationDetail({
  automation,
  projectName,
  projectColor,
  agentName,
  now,
  selectedSessionId,
  onSelectSession,
}: {
  automation: Automation;
  projectName: string;
  projectColor?: string;
  agentName: string;
  now: number;
  selectedSessionId: string | null;
  onSelectSession: (sessionId: string) => void;
}) {
  const [filter, setFilter] = useState<RunFilter>("all");
  const [editing, setEditing] = useState(false);
  const runs = automation.runs || [];
  const latest = runs[0];
  const running = isAutomationRunning(automation);

  // A filter left on "Needs a look" would show the next automation as empty.
  useEffect(() => setFilter("all"), [automation.id]);

  const { started, finished, problems } = useMemo(() => {
    const s = runs.filter(isStarted);
    return {
      started: s.length,
      finished: s.filter((r) => r.status === "completed").length,
      problems: runs.filter(isProblem).length,
    };
  }, [runs]);
  const total = Math.max(automation.runCount || 0, runs.length);
  const shown = filter === "all" ? runs : runs.filter(isProblem);

  const onDelete = async () => {
    const ok = await confirm({
      title: `Delete "${automation.name}"?`,
      description: "The automation and its run history will be removed.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    void DeleteAutomation(automation.id)
      .then(() => {
        void closeWorkspaceTab(automationTabId(automation.id));
        invalidateAutomations();
      })
      .catch(fail("Could not delete automation"));
  };

  const setup: [string, string][] = [
    ["Runs in", SESSION_MODE[automation.sessionMode] || automation.sessionMode],
    ["Agent", agentName],
    ["Model", automation.chat?.model || "Default"],
    ["Effort", automation.chat?.effort || "Default"],
    ["Mode", automation.chat?.permissionMode || "Session default"],
    ["Notifies", NOTIFY[automation.notify] || automation.notify],
    ["Stops", automation.expiresAt ? formatRunTimestamp(automation.expiresAt, now) : "Never"],
    ["Created", formatRunTimestamp(automation.createdAt, now)],
  ];

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-col gap-3 px-7 pb-4 pt-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="min-w-0 truncate text-[16px] font-semibold leading-tight">
            {automation.name}
          </span>
          <span
            className={cn(
              "shrink-0 rounded-full border border-border/60 bg-muted/40 px-2 py-0.5 text-[10.5px] font-medium",
              running ? "text-sky-500" : automation.enabled ? "text-emerald-500" : "text-muted-foreground"
            )}
          >
            {running ? "Running" : automation.archivedAt ? "Archived" : automation.enabled ? "Active" : "Paused"}
          </span>
          {automation.createdBy === "agent" ? (
            <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[10px] text-muted-foreground">
              set up by the agent
            </span>
          ) : null}
        </div>
        <div className="flex min-w-0 items-center gap-1.5 text-[11.5px] text-muted-foreground">
          <span
            aria-hidden
            className="size-2 shrink-0 rounded-[3px]"
            style={{ backgroundColor: projectColor || "currentColor", opacity: projectColor ? 1 : 0.4 }}
          />
          <span className="min-w-0 truncate">{projectName}</span>
          <span aria-hidden>·</span>
          <span className="shrink-0">{scheduleLabel(automation.schedule)}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {running ? (
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                void CancelAutomationRun(automation.id)
                  .then(() => invalidateAutomations())
                  .catch(fail("Could not stop run"))
              }
            >
              <Square className="size-3 fill-current" /> Stop run
            </Button>
          ) : (
            <Button
              size="sm"
              variant="secondary"
              disabled={!!automation.archivedAt}
              onClick={() =>
                void RunAutomationNow(automation.id)
                  .then(() => invalidateAutomations())
                  .catch(fail("Run failed"))
              }
            >
              <Play className="size-3.5" /> Run now
            </Button>
          )}
          {!automation.archivedAt ? (
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                void SetAutomationEnabled(automation.id, !automation.enabled)
                  .then(() => invalidateAutomations())
                  .catch(fail("Failed"))
              }
            >
              {automation.enabled ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
              {automation.enabled ? "Pause" : "Resume"}
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
            <Pencil className="size-3.5" /> Edit
          </Button>
          <span className="flex-1" />
          <Button
            size="sm"
            variant="ghost"
            className="text-muted-foreground"
            onClick={() =>
              void SetAutomationArchived(automation.id, !automation.archivedAt)
                .then(() => invalidateAutomations())
                .catch(fail("Failed"))
            }
          >
            <Archive className="size-3.5" /> {automation.archivedAt ? "Restore" : "Archive"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-muted-foreground hover:text-destructive"
            onClick={() => void onDelete()}
          >
            <Trash2 className="size-3.5" /> Delete
          </Button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-7 pb-8">
        <div className="grid grid-cols-4 gap-5 border-y border-border/40 py-4">
          <AutomationStat
            label="Next run"
            value={automation.enabled ? formatNextRun(automation.nextRunAt, now) : "Off"}
            hint={automation.enabled ? formatRunTimestamp(automation.nextRunAt, now) : undefined}
          />
          <AutomationStat
            label="Last run"
            value={automation.lastRunAt ? formatRunTimestamp(automation.lastRunAt, now) : "None"}
            hint={latest ? runStatusLabel(latest.status) : "Not run yet"}
            tone={latest?.status === "failed" ? "text-destructive" : undefined}
          />
          <AutomationStat
            label="Total runs"
            value={total}
            hint={total > runs.length ? `last ${runs.length} kept` : undefined}
          />
          <AutomationStat
            label="Finished"
            value={started === 0 ? "None" : `${finished} of ${started}`}
            hint={started === 0 ? undefined : problems > 0 ? `${problems} need a look` : "no problems"}
            tone={started > 0 && finished < started ? "text-amber-500" : undefined}
          />
        </div>

        <div className="flex flex-col gap-2">
          <div className="flex items-center">
            <SectionLabel>Prompt</SectionLabel>
            <span className="flex-1" />
            <button
              type="button"
              className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] text-muted-foreground hover:bg-muted/50 hover:text-foreground"
              onClick={() =>
                void navigator.clipboard
                  .writeText(automation.prompt)
                  .then(() => toast.success("Prompt copied"))
                  .catch(() => toast.error("Could not copy"))
              }
            >
              <Copy className="size-3" /> Copy
            </button>
          </div>
          <p className="max-h-36 overflow-y-auto whitespace-pre-wrap rounded-md bg-muted/30 px-3.5 py-3 text-[12px] leading-relaxed text-foreground/90">
            {automation.prompt}
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <SectionLabel>Setup</SectionLabel>
          <dl className="grid grid-cols-2 gap-x-8 gap-y-2">
            {setup.map(([label, value]) => (
              <div key={label} className="flex min-w-0 items-baseline gap-2 text-[11.5px]">
                <dt className="w-[64px] shrink-0 text-muted-foreground">{label}</dt>
                <dd className="min-w-0 truncate text-foreground/90" title={value}>
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <SectionLabel>Runs</SectionLabel>
            <span className="text-[10.5px] tabular-nums text-muted-foreground/70">{runs.length}</span>
            <span className="flex-1" />
            {problems > 0 ? (
              <div className="flex items-center rounded-md bg-muted/40 p-0.5 text-[10.5px]">
                {(["all", "problems"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    aria-pressed={filter === f}
                    onClick={() => setFilter(f)}
                    className={cn(
                      "rounded-[5px] px-2 py-0.5 transition-colors",
                      filter === f
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {f === "all" ? "All" : `Needs a look · ${problems}`}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          {shown.length === 0 ? (
            <p className="py-3 text-[11.5px] text-muted-foreground">Not run yet.</p>
          ) : (
            <div className="flex flex-col">
              {shown.map((run) => (
                <AutomationRunRow
                  key={run.id}
                  run={run}
                  now={now}
                  selected={!!run.sessionId && run.sessionId === selectedSessionId}
                  onSelect={onSelectSession}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      <AutomationEditorDialog
        open={editing}
        projectId={automation.projectId}
        editing={automation}
        onClose={() => setEditing(false)}
        onSaved={() => {
          invalidateAutomations();
          setEditing(false);
        }}
      />
    </div>
  );
}
