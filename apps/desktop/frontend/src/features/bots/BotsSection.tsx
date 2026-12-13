import { useEffect, useMemo, useState } from "react";
import {
  BellOff,
  ChevronRight,
  CircleStop,
  Eye,
  EyeOff,
  MessagesSquare,
  Pencil,
  Trash2,
  UserRoundCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import {
  CancelBotJob,
  ClearBotJob,
  DeleteBot,
  StopAllBotJobs,
  TakeOverBotJob,
} from "../../../wailsjs/go/main/App";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { confirm } from "@/lib/confirm";
import { projectAccent } from "@/lib/projectColors";
import { focusSession, isUnbound } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import {
  ListPutAwayBots,
  PutAwayBotBubble,
  SetBotShowBubble,
  ShowBotBubbleNow,
} from "@/features/bot-overlay";
import { invalidateBots, useBotJobs, useBots } from "@/queries";
import {
  useReportSidebarHit,
  useSidebarNow,
  useSidebarQuery,
} from "@/features/sidebar/SidebarFilter";
import { textMatchesQuery } from "@/features/sidebar/sidebarQuery";
import { formatAge } from "@/features/sidebar/sidebarStatus";
import { BotEditorDialog, type BotEditorTarget } from "./BotEditorDialog";
import { BotListFace } from "./BotListFace";

type BotRowData = {
  id: string;
  name: string;
  purpose?: string;
  soul?: string;
  adapterId?: string;
  sessionId: string;
  color?: string;
  icon?: string;
  lastPromptAt?: number;
  showBubble?: boolean | null;
  expression?: { mood?: string; until?: number } | null;
};

type JobRowData = {
  id: string;
  botId: string;
  projectId?: string;
  title: string;
  status: string;
  sessionId?: string;
  question?: string;
  createdAt?: string;
  startedAt?: number;
  endedAt?: number;
};

const LIVE = new Set(["queued", "running", "needs-you"]);
const ENDED_WORKERS_SHOWN = 3;
const WORKERS_OPEN_KEY = "qterm.sidebar.botWorkersOpen";

const JOB_LOOK: Record<string, { label: string; color?: string }> = {
  queued: { label: "Queued" },
  running: { label: "Running", color: "var(--color-status-running)" },
  "needs-you": { label: "Needs you", color: "var(--color-status-waiting)" },
  done: { label: "Done", color: "var(--color-status-done)" },
  failed: { label: "Failed", color: "var(--destructive)" },
  cancelled: { label: "Cancelled" },
};

const reportErr = (fallback: string) => (e: unknown) => {
  toast.error(String((e as { message?: string })?.message || e || fallback));
};

function loadWorkersOpen(): string[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(WORKERS_OPEN_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function useWorkersOpen(botId: string): [boolean, () => void] {
  const [open, setOpen] = useState(() => loadWorkersOpen().includes(botId));
  const toggle = () =>
    setOpen((current) => {
      try {
        const rest = loadWorkersOpen().filter((id) => id !== botId);
        window.localStorage.setItem(
          WORKERS_OPEN_KEY,
          JSON.stringify(current ? rest : [...rest, botId])
        );
      } catch {
        // ignore storage errors
      }
      return !current;
    });
  return [open, toggle];
}

function jobTimestampMs(job: JobRowData): number {
  if (job.endedAt && job.endedAt > 0) return job.endedAt;
  if (job.startedAt && job.startedAt > 0) return job.startedAt;
  if (job.createdAt) {
    const ms = Date.parse(job.createdAt);
    if (Number.isFinite(ms)) return ms;
  }
  return 0;
}

/** Ask the sidebar BotsSection to open the New Bot dialog. */
export function openNewBot() {
  window.dispatchEvent(new CustomEvent("qterm:new-bot"));
}

function BotWorkerRow({
  bot,
  job,
  onRefresh,
}: {
  bot: BotRowData;
  job: JobRowData;
  onRefresh: () => void;
}) {
  const isActive = useUI((s) => !!job.sessionId && s.focusedSessionId === job.sessionId);
  const projects = useUI((s) => s.projects);
  const now = useSidebarNow();
  const project = useMemo(() => {
    if (!job.projectId || isUnbound(job.projectId)) return null;
    return projects.find((p) => p.id === job.projectId) ?? null;
  }, [projects, job.projectId]);
  const live = LIVE.has(job.status);
  const look = JOB_LOOK[job.status] ?? { label: job.status };
  const at = jobTimestampMs(job);

  const openJob = () => {
    if (job.sessionId) void focusSession(job.sessionId, { mode: "preview" });
  };

  const takeOver = async () => {
    const ok = await confirm({
      title: `Take over “${job.title || "this job"}”?`,
      description: `${bot.name} will stop managing it, and the session becomes yours.`,
      confirmLabel: "Take over",
    });
    if (!ok) return;
    try {
      const sid = await TakeOverBotJob(job.id);
      onRefresh();
      if (sid) void focusSession(sid);
    } catch (e) {
      reportErr("Could not take over job")(e);
    }
  };

  const cancel = async () => {
    const ok = await confirm({
      title: `Cancel “${job.title || "this job"}”?`,
      description: "The worker will stop.",
      confirmLabel: "Cancel job",
      destructive: true,
    });
    if (!ok) return;
    try {
      await CancelBotJob(job.id);
      onRefresh();
    } catch (e) {
      reportErr("Could not cancel job")(e);
    }
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <button
          type="button"
          onClick={openJob}
          title={`${job.title || "Job"} · ${look.label}${project ? ` · ${project.name}` : ""}`}
          className={cn(
            "flex min-h-7 w-full items-center gap-2 rounded-md py-1 pl-[42px] pr-3 text-left text-xs transition-colors",
            "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
            isActive
              ? "bg-primary/10 font-medium text-foreground"
              : "text-foreground/75 hover:text-foreground",
            !live && !isActive && "opacity-65"
          )}
        >
          <span
            aria-hidden
            className={cn(
              "size-1.5 shrink-0 rounded-full",
              !look.color && "bg-muted-foreground/50",
              job.status === "running" && "animate-pulse"
            )}
            style={look.color ? { backgroundColor: look.color } : undefined}
          />
          <span className="min-w-0 flex-1 truncate leading-tight">{job.title || "Job"}</span>
          {project ? (
            <span
              aria-hidden
              className="size-2 shrink-0 rounded-[3px]"
              style={{ backgroundColor: projectAccent(project.color) }}
            />
          ) : null}
          <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
            {job.status === "needs-you" ? "needs you" : at ? formatAge(at, now) : ""}
          </span>
        </button>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-48">
        <ContextMenuItem onClick={openJob}>
          <Eye className="size-3.5 opacity-70" />
          Open
        </ContextMenuItem>
        {job.sessionId ? (
          <ContextMenuItem onClick={() => void takeOver()}>
            <UserRoundCheck className="size-3.5 opacity-70" />
            Take over…
          </ContextMenuItem>
        ) : null}
        <ContextMenuSeparator />
        {live ? (
          <ContextMenuItem onClick={() => void cancel()}>
            <CircleStop className="size-3.5 opacity-70" />
            Cancel job…
          </ContextMenuItem>
        ) : (
          <ContextMenuItem
            onClick={() =>
              void ClearBotJob(job.id).then(onRefresh).catch(reportErr("Could not clear job"))
            }
          >
            <X className="size-3.5 opacity-70" />
            Clear
          </ContextMenuItem>
        )}
      </ContextMenuContent>
    </ContextMenu>
  );
}

function BotRow({
  bot,
  jobs,
  putAway,
  onEdit,
  onDelete,
  onRefresh,
}: {
  bot: BotRowData;
  jobs: JobRowData[];
  putAway: boolean;
  onEdit: (bot: BotRowData) => void;
  onDelete: (bot: BotRowData) => void;
  onRefresh: () => void;
}) {
  const isActive = useUI((s) => !!bot.sessionId && s.focusedSessionId === bot.sessionId);
  const [workersOpen, toggleWorkers] = useWorkersOpen(bot.id);

  const live = useMemo(() => jobs.filter((j) => LIVE.has(j.status)), [jobs]);
  const workers = useMemo(() => {
    const withSession = jobs.filter((j) => !!j.sessionId);
    const liveWithSession = withSession.filter((j) => LIVE.has(j.status));
    const endedWithSession = withSession.filter((j) => !LIVE.has(j.status));
    return [...liveWithSession, ...endedWithSession.slice(0, ENDED_WORKERS_SHOWN)];
  }, [jobs]);

  const needsYou = live.some((j) => j.status === "needs-you");
  const inBubble = bot.showBubble === true;

  const openBot = () => {
    if (bot.sessionId) void focusSession(bot.sessionId, { mode: "preview" });
  };

  const stopAll = async () => {
    const ok = await confirm({
      title: `Stop all jobs for “${bot.name}”?`,
      description: `${live.length} running ${live.length === 1 ? "job" : "jobs"} will be cancelled.`,
      confirmLabel: "Stop all",
      destructive: true,
    });
    if (!ok) return;
    try {
      await StopAllBotJobs(bot.id);
      onRefresh();
    } catch (e) {
      reportErr("Could not stop jobs")(e);
    }
  };

  return (
    <div className="min-w-0">
      <div className="group/bot relative">
        <ContextMenu>
          <ContextMenuTrigger asChild>
            <button
              type="button"
              onClick={openBot}
              title={`${bot.name}${bot.purpose ? ` — ${bot.purpose}` : ""}`}
              className={cn(
                "flex min-h-8 w-full items-center gap-2 rounded-md px-3 py-1 text-left text-xs transition-colors",
                "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                workers.length > 0 && "pr-8",
                isActive
                  ? "bg-primary/10 font-medium text-foreground"
                  : "text-foreground/85 hover:text-foreground"
              )}
            >
              <BotListFace
                bot={bot}
                sessionId={bot.sessionId}
                liveJobs={live.length}
                needsYou={needsYou}
              />
              <span
                className={cn(
                  "min-w-0 flex-1 truncate leading-tight",
                  needsYou && "text-[color:var(--color-status-waiting)]"
                )}
              >
                {bot.name}
              </span>
              {needsYou ? (
                <span className="shrink-0 text-[10.5px] font-normal text-[color:var(--color-status-waiting)]">
                  needs you
                </span>
              ) : null}
            </button>
          </ContextMenuTrigger>
          <ContextMenuContent className="w-48">
            <ContextMenuItem onClick={openBot}>
              <MessagesSquare className="size-3.5 opacity-70" />
              Open
            </ContextMenuItem>
            <ContextMenuItem onClick={() => onEdit(bot)}>
              <Pencil className="size-3.5 opacity-70" />
              Edit…
            </ContextMenuItem>
            {inBubble ? (
              <>
                {putAway ? (
                  <ContextMenuItem
                    onClick={() =>
                      void ShowBotBubbleNow(bot.id)
                        .then(onRefresh)
                        .catch(reportErr("Could not show bubble"))
                    }
                  >
                    <Eye className="size-3.5 opacity-70" />
                    Show bubble now
                  </ContextMenuItem>
                ) : (
                  <ContextMenuItem
                    onClick={() =>
                      void PutAwayBotBubble(bot.id, true)
                        .then(onRefresh)
                        .catch(reportErr("Could not hide bubble"))
                    }
                  >
                    <BellOff className="size-3.5 opacity-70" />
                    Hide until needed
                  </ContextMenuItem>
                )}
                <ContextMenuItem
                  onClick={() =>
                    void SetBotShowBubble(bot.id, false)
                      .then(onRefresh)
                      .catch(reportErr("Could not hide bubble"))
                  }
                >
                  <EyeOff className="size-3.5 opacity-70" />
                  Hide bubble
                </ContextMenuItem>
              </>
            ) : (
              <ContextMenuItem
                onClick={() =>
                  void SetBotShowBubble(bot.id, true)
                    .then(onRefresh)
                    .catch(reportErr("Could not show bubble"))
                }
              >
                <Eye className="size-3.5 opacity-70" />
                Show bubble
              </ContextMenuItem>
            )}
            {live.length > 0 ? (
              <ContextMenuItem onClick={() => void stopAll()}>
                <CircleStop className="size-3.5 opacity-70" />
                Stop all jobs…
              </ContextMenuItem>
            ) : null}
            <ContextMenuSeparator />
            <ContextMenuItem
              className="text-destructive focus:bg-destructive/10 focus:text-destructive"
              onClick={() => onDelete(bot)}
            >
              <Trash2 className="size-3.5 opacity-70" />
              Delete…
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>

        {workers.length > 0 ? (
          <button
            type="button"
            tabIndex={-1}
            onClick={toggleWorkers}
            aria-expanded={workersOpen}
            aria-label={workersOpen ? "Hide workers" : "Show workers"}
            title={`${workers.length} ${workers.length === 1 ? "worker" : "workers"}`}
            className="absolute right-1.5 top-1/2 flex size-5 -translate-y-1/2 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ChevronRight
              className={cn("size-3.5 transition-transform duration-200", workersOpen && "rotate-90")}
            />
          </button>
        ) : null}
      </div>

      {workers.length > 0 ? (
        <Collapsible open={workersOpen}>
          <CollapsibleContent>
            {workers.map((job) => (
              <BotWorkerRow key={job.id} bot={bot} job={job} onRefresh={onRefresh} />
            ))}
          </CollapsibleContent>
        </Collapsible>
      ) : null}
    </div>
  );
}

/** Bots listed above projects: click opens the bot's chat, right-click for actions, workers fold underneath. */
export function BotsSection() {
  const { data: botsData } = useBots();
  const { data: jobsData } = useBotJobs();
  const bots = useMemo(() => ((botsData as BotRowData[]) || []).slice(), [botsData]);
  const jobs = useMemo(() => ((jobsData as JobRowData[]) || []).slice(), [jobsData]);
  const [editor, setEditor] = useState<BotEditorTarget | null>(null);
  const [putAwayIds, setPutAwayIds] = useState<Set<string>>(() => new Set());

  const loadPutAway = () => {
    void ListPutAwayBots()
      .then((ids) => setPutAwayIds(new Set(ids || [])))
      .catch(() => {});
  };

  const refresh = () => {
    invalidateBots();
    loadPutAway();
  };

  useEffect(() => {
    loadPutAway();
    const offBots = EventsOn("bots:changed", () => refresh());
    const offOverlay = EventsOn("bot-overlay:changed", () => loadPutAway());
    const onNewBot = () => setEditor({ mode: "new" });
    window.addEventListener("qterm:new-bot", onNewBot);
    return () => {
      offBots?.();
      offOverlay?.();
      window.removeEventListener("qterm:new-bot", onNewBot);
    };
  }, []);

  const jobsByBot = useMemo(() => {
    const map = new Map<string, JobRowData[]>();
    for (const job of jobs) {
      const list = map.get(job.botId) || [];
      list.push(job);
      map.set(job.botId, list);
    }
    return map;
  }, [jobs]);

  const query = useSidebarQuery();
  const visibleBots = query
    ? bots.filter((bot) => {
        if (textMatchesQuery(bot.name, query) || textMatchesQuery(bot.purpose, query)) return true;
        return (jobsByBot.get(bot.id) || []).some((job) => textMatchesQuery(job.title, query));
      })
    : bots;
  useReportSidebarHit("bots", bots.length > 0 && (!query || visibleBots.length > 0));
  const hideList = bots.length === 0 || (!!query && visibleBots.length === 0);

  const removeBot = async (bot: BotRowData) => {
    const ok = await confirm({
      title: `Delete “${bot.name}”?`,
      description: "Its standing profile and active jobs will be removed.",
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    try {
      await DeleteBot(bot.id);
      refresh();
    } catch (e) {
      reportErr("Could not remove bot")(e);
    }
  };

  return (
    <div className={cn("min-w-0", !hideList && "border-b border-border/60 pb-1")}>
      {hideList ? null : (
        <>
          <div className="select-none px-2 pb-0.5 pt-1 text-[8.5px] font-medium uppercase tracking-wider text-muted-foreground/45">
            Bots
          </div>
          <div className="flex max-h-[32vh] min-w-0 flex-col gap-0.5 overflow-y-auto">
            {visibleBots.map((bot) => (
              <BotRow
                key={bot.id}
                bot={bot}
                jobs={jobsByBot.get(bot.id) || []}
                putAway={putAwayIds.has(bot.id)}
                onEdit={(target) => setEditor({ mode: "edit", bot: target })}
                onDelete={(target) => void removeBot(target)}
                onRefresh={refresh}
              />
            ))}
          </div>
        </>
      )}

      <BotEditorDialog
        target={editor}
        onClose={() => setEditor(null)}
        onSaved={refresh}
      />
    </div>
  );
}
