import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArrowUpRight,
  CalendarClock,
  Pause,
  Play,
  Plus,
  Square,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import {
  CancelScheduleRun,
  DeleteSchedule,
  RunScheduleNow,
  SetScheduleArchived,
  SetScheduleEnabled,
} from "../../../wailsjs/go/main/App";
import { confirm } from "@/lib/confirm";
import { focusSession } from "@/lib/sessions";
import { ProjectDot } from "@/components/project";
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
import { invalidateSchedules, useSchedules } from "@/queries";
import { useUI } from "@/store/ui";
import { ScheduleEditorDialog } from "./ScheduleEditorDialog";
import { openScheduleDetail } from "./openScheduleDetail";
import {
  formatNextRun,
  isScheduleRunning,
  timingLabel,
} from "./format";
import { isOver } from "./scheduleRows";
import type { Schedule } from "./types";

type Props = {
  open: boolean;
  projectId?: string | null;
  onClose: () => void;
  /** When true, open the create editor as soon as the manager mounts open. */
  createOnOpen?: boolean;
};

/** Project/palette surface for scheduled prompts, live status, and run history. */
export function SchedulesManagerDialog({
  open,
  projectId: preferredProjectId,
  onClose,
  createOnOpen = false,
}: Props) {
  const { data } = useSchedules();
  const items = useMemo(() => ((data as Schedule[]) || []).filter((a) => !a.archivedAt), [data]);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<Schedule | null>(null);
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
  const current = projects.find((p) => p.id === projectId);

  const visible = useMemo(() => {
    if (!preferredProjectId) return items;
    return items.filter((a) => a.projectId === preferredProjectId);
  }, [items, preferredProjectId]);

  const refresh = useCallback(() => {
    invalidateSchedules();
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
      return;
    }
    const off = EventsOn("schedules:changed", () => refresh());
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

  const removeItem = async (item: Schedule) => {
    const ok = await confirm({
      title: `Delete “${item.name}”?`,
      description: "The schedule and its run history will be removed.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    try {
      await DeleteSchedule(item.id);
      refresh();
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not delete schedule"));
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
            <DialogTitle className="text-[14px]">Schedules</DialogTitle>
            <DialogDescription className="text-[12px]">
              Prompts sent to the agent at set times, or once.
            </DialogDescription>
          </DialogHeader>

          <div className="flex items-center justify-between gap-2 px-4 py-2">
            <div className="flex min-w-0 items-center gap-1.5 text-[12px] text-muted-foreground">
              {current ? <ProjectDot color={current.color} /> : null}
              <span className="truncate">{current?.name || "No project"}</span>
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
                <span>New schedule</span>
              </button>
            ) : (
              <ul className="space-y-1">
                {visible.map((item) => {
                  const project = projects.find((p) => p.id === item.projectId);
                  const runs = item.runs || [];
                  const lastRun = runs[0];
                  const running = isScheduleRunning(item);
                  const targetSessionId = item.sessionId || lastRun?.sessionId;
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
                            openScheduleDetail(item.id, item.projectId);
                            onClose();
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
                          <div className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
                            {project ? (
                              <>
                                <ProjectDot color={project.color} />
                                <span className="max-w-[40%] shrink-0 truncate">{project.name}</span>
                                <span>·</span>
                              </>
                            ) : null}
                            <span className="truncate">
                              {timingLabel(item.timing, now)}
                              {` · ${item.enabled ? formatNextRun(item.nextRunAt, now) : isOver(item, now) ? "done" : "paused"}`}
                            </span>
                          </div>
                          {lastRun?.status === "failed" && lastRun.error ? (
                            <div className="mt-0.5 truncate text-[11px] text-destructive/90">
                              {lastRun.error}
                            </div>
                          ) : null}
                        </button>
                        <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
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
                          {isOver(item, now) ? null : (
                            <WithTooltip label={item.enabled ? "Pause" : "Resume"}>
                              <Button
                                size="icon"
                                variant="ghost"
                                aria-label={item.enabled ? "Pause schedule" : "Resume schedule"}
                                className="size-6 text-muted-foreground"
                                onClick={() =>
                                  void SetScheduleEnabled(item.id, !item.enabled)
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
                          )}
                          {running ? (
                            <WithTooltip label="Stop run">
                              <Button
                                size="icon"
                                variant="ghost"
                                aria-label="Stop run"
                                className="size-6 text-destructive hover:text-destructive"
                                onClick={() =>
                                  void CancelScheduleRun(item.id)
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
                                  void RunScheduleNow(item.id)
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
                          <WithTooltip label="Archive">
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label="Archive schedule"
                              className="size-6 text-muted-foreground"
                              onClick={() =>
                                void SetScheduleArchived(item.id, true)
                                  .then(() => refresh())
                                  .catch((e) =>
                                    toast.error(
                                      String((e as { message?: string })?.message || e || "Failed")
                                    )
                                  )
                              }
                            >
                              <Archive className="size-3" />
                            </Button>
                          </WithTooltip>
                          <WithTooltip label="Delete">
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label="Delete schedule"
                              className="size-6 text-muted-foreground hover:text-destructive"
                              onClick={() => void removeItem(item)}
                            >
                              <Trash2 className="size-3" />
                            </Button>
                          </WithTooltip>
                        </div>
                      </div>

                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <ScheduleEditorDialog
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
