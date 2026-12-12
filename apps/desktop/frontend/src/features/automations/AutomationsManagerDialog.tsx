import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  CalendarClock,
  ChevronRight,
  History,
  Pause,
  Play,
  Plus,
  Square,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import {
  CancelAutomationRun,
  DeleteAutomation,
  RunAutomationNow,
  SetAutomationEnabled,
} from "../../../wailsjs/go/main/App";
import { confirm } from "@/lib/confirm";
import { focusSession } from "@/lib/sessions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { invalidateAutomations, useAutomations } from "@/queries";
import { useUI } from "@/store/ui";
import { AutomationEditorDialog } from "./AutomationEditorDialog";
import {
  formatNextRun,
  formatRunDuration,
  formatRunTimestamp,
  isAutomationRunning,
  runStatusLabel,
  scheduleLabel,
} from "./format";
import type { Automation, AutomationRun } from "./types";

type Props = {
  open: boolean;
  projectId?: string | null;
  onClose: () => void;
  /** When true, open the create editor as soon as the manager mounts open. */
  createOnOpen?: boolean;
};

function runStatusTone(status: string): string {
  switch (status) {
    case "running":
      return "bg-sky-500/15 text-sky-500";
    case "completed":
      return "bg-emerald-500/15 text-emerald-500";
    case "failed":
      return "bg-destructive/15 text-destructive";
    case "cancelled":
    case "skipped-busy":
    case "missed":
      return "bg-amber-500/15 text-amber-500";
    default:
      return "bg-muted text-muted-foreground";
  }
}

/** Project/palette surface for scheduled prompts, live status, and run history. */
export function AutomationsManagerDialog({
  open,
  projectId: preferredProjectId,
  onClose,
  createOnOpen = false,
}: Props) {
  const { data } = useAutomations();
  const items = useMemo(() => ((data as Automation[]) || []).slice(), [data]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Automation | null>(null);
  const [expandedHistoryId, setExpandedHistoryId] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const createOnceRef = useRef(false);
  const projects = useUI((s) => s.projects);
  const activeScope = useUI((s) => s.activeScope);

  const projectId = useMemo(() => {
    if (preferredProjectId && projects.some((p) => p.id === preferredProjectId)) {
      return preferredProjectId;
    }
    if (projects.some((p) => p.id === activeScope)) return activeScope;
    return projects[0]?.id || "";
  }, [preferredProjectId, activeScope, projects]);

  const visible = useMemo(() => {
    if (!preferredProjectId) return items;
    return items.filter((a) => a.projectId === preferredProjectId);
  }, [items, preferredProjectId]);

  const refresh = useCallback(() => {
    invalidateAutomations();
  }, []);

  const onCreate = useCallback(() => {
    if (!projectId) {
      toast.error("Add a project first.");
      return;
    }
    setEditing(null);
    setEditorOpen(true);
  }, [projectId]);

  useEffect(() => {
    if (!open) {
      createOnceRef.current = false;
      setEditorOpen(false);
      setEditing(null);
      setExpandedHistoryId(null);
      return;
    }
    const off = EventsOn("automations:changed", () => refresh());
    const tick = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      off?.();
      window.clearInterval(tick);
    };
  }, [open, refresh]);

  useEffect(() => {
    if (!open || !createOnOpen || createOnceRef.current) return;
    createOnceRef.current = true;
    onCreate();
  }, [open, createOnOpen, onCreate]);

  const removeItem = async (item: Automation) => {
    const ok = await confirm({
      title: `Delete “${item.name}”?`,
      description: "This scheduled automation and its run history will be removed.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    try {
      await DeleteAutomation(item.id);
      if (expandedHistoryId === item.id) setExpandedHistoryId(null);
      refresh();
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not delete automation"));
    }
  };

  return (
    <>
      <Dialog
        open={open && !editorOpen}
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
      >
        <DialogContent size="lg" className="gap-0 p-0" showClose>
          <DialogHeader className="border-b border-border/50 px-4 py-3 pr-10">
            <DialogTitle className="text-[14px]">Automations</DialogTitle>
            <DialogDescription className="text-[12px]">
              Schedule recurring agent prompts for your projects.
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center justify-between gap-2 px-4 py-2">
            <div className="truncate text-[12px] text-muted-foreground">
              {projects.find((p) => p.id === projectId)?.name || "No project"}
            </div>
            <Button
              size="sm"
              variant="secondary"
              className="h-7 gap-1 px-2 text-[11px]"
              disabled={!projectId}
              onClick={onCreate}
            >
              <Plus className="size-3.5" />
              New
            </Button>
          </div>

          <div className="max-h-[min(60vh,28rem)] overflow-y-auto px-2 pb-3">
            {visible.length === 0 ? (
              <button
                type="button"
                className="mt-1 flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] leading-snug text-muted-foreground hover:bg-accent/50 hover:text-foreground disabled:opacity-50"
                onClick={onCreate}
                disabled={!projectId}
              >
                <CalendarClock className="size-4 shrink-0 opacity-60" />
                <span>New automation</span>
              </button>
            ) : (
              <ul className="space-y-1">
                {visible.map((item) => {
                  const projectName = projects.find((p) => p.id === item.projectId)?.name;
                  const runs = item.runs || [];
                  const lastRun = runs[0];
                  const running = isAutomationRunning(item);
                  const targetSessionId = item.sessionId || lastRun?.sessionId;
                  const historyOpen = expandedHistoryId === item.id;
                  return (
                    <li key={item.id} className="rounded-lg">
                      <div
                        className={cn(
                          "group flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-accent/50",
                          !item.enabled && !running && "opacity-60"
                        )}
                      >
                        <button
                          type="button"
                          className="min-w-0 flex-1 text-left"
                          onClick={() => {
                            setEditing(item);
                            setEditorOpen(true);
                          }}
                        >
                          <div className="flex items-center gap-2">
                            <span className="truncate text-[13px] font-medium leading-snug">
                              {item.name}
                            </span>
                            {running ? (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded bg-sky-500/15 px-1.5 py-px text-[10px] text-sky-500">
                                <span className="size-1.5 animate-pulse rounded-full bg-sky-500" />
                                Running
                              </span>
                            ) : lastRun?.status === "failed" ? (
                              <span
                                className="shrink-0 rounded bg-destructive/15 px-1.5 py-px text-[10px] text-destructive"
                                title={lastRun.error || "Last run failed"}
                              >
                                Failed
                              </span>
                            ) : lastRun?.status === "cancelled" ? (
                              <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-px text-[10px] text-amber-500">
                                Stopped
                              </span>
                            ) : item.runCount ? (
                              <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
                                {item.runCount} run{item.runCount === 1 ? "" : "s"}
                              </span>
                            ) : null}
                          </div>
                          <div className="truncate text-[11px] text-muted-foreground">
                            {scheduleLabel(item.schedule)}
                            {item.enabled ? ` · ${formatNextRun(item.nextRunAt, now)}` : " · paused"}
                            {projectName ? ` · ${projectName}` : ""}
                          </div>
                          {lastRun?.status === "failed" && lastRun.error ? (
                            <div className="mt-0.5 truncate text-[11px] text-destructive/90">
                              {lastRun.error}
                            </div>
                          ) : null}
                        </button>
                        <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                          {runs.length > 0 ? (
                            <WithTooltip label={historyOpen ? "Hide history" : "Run history"}>
                              <Button
                                size="icon"
                                variant="ghost"
                                aria-label="Toggle run history"
                                aria-expanded={historyOpen}
                                className={cn(
                                  "size-6 text-muted-foreground",
                                  historyOpen && "bg-accent text-foreground"
                                )}
                                onClick={() =>
                                  setExpandedHistoryId(historyOpen ? null : item.id)
                                }
                              >
                                <History className="size-3.5" />
                              </Button>
                            </WithTooltip>
                          ) : null}
                          {targetSessionId ? (
                            <WithTooltip label="Open session">
                              <Button
                                size="icon"
                                variant="ghost"
                                aria-label="Open session"
                                className="size-6 text-muted-foreground"
                                onClick={() => {
                                  focusSession(targetSessionId);
                                  onClose();
                                }}
                              >
                                <ArrowUpRight className="size-3.5" />
                              </Button>
                            </WithTooltip>
                          ) : null}
                          <WithTooltip label={item.enabled ? "Pause" : "Resume"}>
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label={item.enabled ? "Pause automation" : "Resume automation"}
                              className="size-6 text-muted-foreground"
                              onClick={() =>
                                void SetAutomationEnabled(item.id, !item.enabled)
                                  .then(() => refresh())
                                  .catch((e) =>
                                    toast.error(
                                      String((e as { message?: string })?.message || e || "Failed")
                                    )
                                  )
                              }
                            >
                              {item.enabled ? (
                                <Pause className="size-3" />
                              ) : (
                                <Play className="size-3" />
                              )}
                            </Button>
                          </WithTooltip>
                          {running ? (
                            <WithTooltip label="Stop run">
                              <Button
                                size="icon"
                                variant="ghost"
                                aria-label="Stop run"
                                className="size-6 text-destructive hover:text-destructive"
                                onClick={() =>
                                  void CancelAutomationRun(item.id)
                                    .then(() => {
                                      toast.success(`Stopped “${item.name}”`);
                                      refresh();
                                    })
                                    .catch((e) =>
                                      toast.error(
                                        String(
                                          (e as { message?: string })?.message || e || "Could not stop run"
                                        )
                                      )
                                    )
                                }
                              >
                                <Square className="size-3 fill-current" />
                              </Button>
                            </WithTooltip>
                          ) : (
                            <WithTooltip label="Run now">
                              <Button
                                size="icon"
                                variant="ghost"
                                aria-label="Run now"
                                className="size-6 text-muted-foreground"
                                onClick={() =>
                                  void RunAutomationNow(item.id)
                                    .then(() => {
                                      toast.success(`Triggered “${item.name}”`);
                                      refresh();
                                    })
                                    .catch((e) =>
                                      toast.error(
                                        String(
                                          (e as { message?: string })?.message || e || "Run failed"
                                        )
                                      )
                                    )
                                }
                              >
                                <Play className="size-3 fill-current" />
                              </Button>
                            </WithTooltip>
                          )}
                          <WithTooltip label="Delete">
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label="Delete automation"
                              className="size-6 text-muted-foreground hover:text-destructive"
                              onClick={() => void removeItem(item)}
                            >
                              <Trash2 className="size-3" />
                            </Button>
                          </WithTooltip>
                        </div>
                      </div>

                      {historyOpen && runs.length > 0 ? (
                        <div className="mx-2.5 mb-2 rounded-md border border-border/50 bg-muted/25 px-2.5 py-2">
                          <div className="mb-1.5 flex items-center gap-1 text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
                            <ChevronRight className="size-3 rotate-90 opacity-70" />
                            Recent runs ({runs.length})
                          </div>
                          <ul className="space-y-1.5">
                            {runs.slice(0, 8).map((run: AutomationRun) => {
                              const dur = formatRunDuration(run.startedAt, run.endedAt);
                              return (
                                <li
                                  key={run.id}
                                  className="flex items-start gap-2 text-[11.5px] leading-snug"
                                >
                                  <span
                                    className={cn(
                                      "mt-0.5 shrink-0 rounded px-1.5 py-px text-[10px] font-medium",
                                      runStatusTone(run.status)
                                    )}
                                  >
                                    {runStatusLabel(run.status)}
                                  </span>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                                      <span>{formatRunTimestamp(run.startedAt, now)}</span>
                                      {dur ? <span className="tabular-nums">· {dur}</span> : null}
                                      <span className="opacity-75">· {run.trigger}</span>
                                    </div>
                                    {run.error ? (
                                      <p className="mt-0.5 break-words text-[11px] text-destructive">
                                        {run.error}
                                      </p>
                                    ) : run.summary ? (
                                      <p className="mt-0.5 truncate text-[11px] text-foreground/80">
                                        {run.summary}
                                      </p>
                                    ) : null}
                                  </div>
                                  {run.sessionId ? (
                                    <Button
                                      type="button"
                                      size="icon"
                                      variant="ghost"
                                      aria-label="Open run session"
                                      className="size-5 shrink-0 text-muted-foreground"
                                      onClick={() => {
                                        focusSession(run.sessionId!);
                                        onClose();
                                      }}
                                    >
                                      <ArrowUpRight className="size-3" />
                                    </Button>
                                  ) : null}
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <AutomationEditorDialog
        open={editorOpen}
        projectId={editing?.projectId || projectId}
        editing={editing}
        onClose={() => {
          setEditorOpen(false);
          setEditing(null);
        }}
        onSaved={() => {
          refresh();
          setEditorOpen(false);
          setEditing(null);
        }}
      />
    </>
  );
}
