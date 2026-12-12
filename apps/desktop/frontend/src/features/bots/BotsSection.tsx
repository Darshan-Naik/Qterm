import { useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import {
  CancelBotJob,
  ClearBotJob,
  DeleteBot,
  StopAllBotJobs,
  TakeOverBotJob,
} from "../../../wailsjs/go/main/App";
import { confirm } from "@/lib/confirm";
import { focusSession } from "@/lib/sessions";
import { OpenBotOverlayChat, SetBotShowBubble } from "@/features/bot-overlay";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { invalidateBots, useBotJobs, useBots } from "@/queries";
import { BotEditorDialog, type BotEditorTarget } from "./BotEditorDialog";
import { BotListFace } from "./BotListFace";
import { useReportSidebarHit, useSidebarQuery } from "@/features/sidebar/SidebarFilter";
import { textMatchesQuery } from "@/features/sidebar/sidebarQuery";

type BotRow = {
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

type JobRow = {
  id: string;
  botId: string;
  title: string;
  status: string;
  sessionId?: string;
  question?: string;
};

const LIVE = new Set(["queued", "running", "needs-you"]);

function jobLabel(status: string): string {
  if (status === "needs-you") return "Needs you";
  if (status === "running") return "Running";
  if (status === "queued") return "Queued";
  if (status === "done") return "Done";
  if (status === "failed") return "Failed";
  if (status === "cancelled") return "Cancelled";
  return status;
}

const reportErr = (fallback: string) => (e: unknown) => {
  toast.error(String((e as { message?: string })?.message || e || fallback));
};

/** Ask the sidebar BotsSection to open the New Bot dialog. */
export function openNewBot() {
  window.dispatchEvent(new CustomEvent("qterm:new-bot"));
}

/** Compact bots list with editor and job take-over / cancel. */
export function BotsSection() {
  const { data: botsData } = useBots();
  const { data: jobsData } = useBotJobs();
  const bots = useMemo(() => ((botsData as BotRow[]) || []).slice(), [botsData]);
  const jobs = useMemo(() => ((jobsData as JobRow[]) || []).slice(), [jobsData]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editor, setEditor] = useState<BotEditorTarget | null>(null);

  const refresh = () => invalidateBots();

  useEffect(() => {
    const off = EventsOn("bots:changed", () => refresh());
    const onNewBot = () => setEditor({ mode: "new" });
    window.addEventListener("qterm:new-bot", onNewBot);
    return () => {
      off?.();
      window.removeEventListener("qterm:new-bot", onNewBot);
    };
  }, []);

  const jobsByBot = useMemo(() => {
    const map = new Map<string, JobRow[]>();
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
  // No bots: hide the whole section. New bot lives in the app menu and sidebar context menu.
  const hideList = bots.length === 0 || (!!query && visibleBots.length === 0);

  const removeBot = async (bot: BotRow) => {
    const ok = await confirm({
      title: `Remove “${bot.name}”?`,
      description: "Its standing profile and active jobs will be removed.",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!ok) return;
    try {
      await DeleteBot(bot.id);
      if (openId === bot.id) setOpenId(null);
      refresh();
    } catch (e) {
      reportErr("Could not remove bot")(e);
    }
  };

  return (
    <div className={cn("min-w-0", !hideList && "border-b border-border/60 pb-1.5")}>
      {hideList ? null : (
        <>
          <div className="flex items-center px-2 pb-0.5 pt-1">
            <div className="min-w-0 flex-1 text-[8.5px] font-medium uppercase leading-none tracking-wider text-muted-foreground/45">
              Bots
            </div>
            <WithTooltip label="New bot">
              <Button
                size="icon"
                variant="ghost"
                aria-label="New bot"
                className="size-5 shrink-0 text-muted-foreground/60 hover:text-foreground [&_svg]:size-3"
                onClick={() => setEditor({ mode: "new" })}
              >
                <Plus className="size-3" />
              </Button>
            </WithTooltip>
          </div>

          {(
            <div className="flex min-w-0 flex-col gap-0.5">
              {visibleBots.map((bot) => {
                const expanded = openId === bot.id;
                const botJobs = jobsByBot.get(bot.id) || [];
                const live = botJobs.filter((j) => LIVE.has(j.status));
                const ended = botJobs.filter((j) => !LIVE.has(j.status)).slice(0, 4);
                const needsYou = live.some((j) => j.status === "needs-you");
                return (
                  <div key={bot.id} className="min-w-0">
                    <div className="group relative flex min-h-8 w-full min-w-0 items-center rounded-md pr-1 text-xs leading-tight text-foreground/85 transition-colors hover:text-foreground">
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 items-center gap-2 px-3 py-1 text-left"
                        onClick={() => setOpenId(expanded ? null : bot.id)}
                        aria-expanded={expanded}
                      >
                        <BotListFace
                          bot={bot}
                          sessionId={bot.sessionId}
                          liveJobs={live.length}
                          needsYou={needsYou}
                        />
                        <span
                          className={cn(
                            "min-w-0 truncate",
                            needsYou && "text-[color:var(--color-status-waiting)]"
                          )}
                        >
                          {bot.name}
                        </span>
                        {needsYou ? (
                          <span className="ml-auto shrink-0 text-[10.5px] text-[color:var(--color-status-waiting)]">
                            needs you
                          </span>
                        ) : live.length > 0 ? (
                          <span className="ml-auto shrink-0 text-[10.5px] tabular-nums text-muted-foreground/50">
                            {live.length}
                          </span>
                        ) : null}
                      </button>
                      <div className="flex shrink-0 items-center opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                        <button
                          type="button"
                          className="rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:text-foreground"
                          onClick={() => setEditor({ mode: "edit", bot })}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:text-destructive"
                          onClick={() => void removeBot(bot)}
                        >
                          Remove
                        </button>
                      </div>
                    </div>

                    {expanded ? (
                      <div className="mb-1 ml-2 min-w-0 space-y-0.5 border-l border-border/60 pl-2">
                        <div className="flex flex-wrap items-center gap-2 px-1.5 py-1">
                          <button
                            type="button"
                            className="text-[11px] text-muted-foreground hover:text-foreground"
                            onClick={() => focusSession(bot.sessionId)}
                          >
                            Open chat
                          </button>
                          <button
                            type="button"
                            className="text-[11px] text-muted-foreground hover:text-foreground"
                            onClick={() => void OpenBotOverlayChat(bot.id).catch(reportErr("Could not open overlay"))}
                          >
                            Overlay
                          </button>
                          <button
                            type="button"
                            className="text-[11px] text-muted-foreground hover:text-foreground"
                            onClick={() =>
                              void SetBotShowBubble(bot.id, !bot.showBubble)
                                .then(refresh)
                                .catch(reportErr("Could not update bubble"))
                            }
                          >
                            {bot.showBubble ? "Hide bubble" : "Show bubble"}
                          </button>
                          {live.length > 0 ? (
                            <button
                              type="button"
                              className="text-[11px] text-muted-foreground hover:text-foreground"
                              onClick={() =>
                                void StopAllBotJobs(bot.id)
                                  .then(refresh)
                                  .catch(reportErr("Could not stop jobs"))
                              }
                            >
                              Stop all
                            </button>
                          ) : null}
                        </div>

                        {live.length === 0 && ended.length === 0 ? (
                          <p className="px-1.5 py-1 text-[11px] text-muted-foreground/80">
                            No jobs yet
                          </p>
                        ) : null}

                        {live.map((job) => (
                          <div
                            key={job.id}
                            className="group/job flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-[12.5px] text-muted-foreground hover:bg-sidebar-accent/35 hover:text-sidebar-foreground"
                          >
                            <button
                              type="button"
                              className="min-w-0 flex-1 truncate text-left"
                              onClick={() => job.sessionId && focusSession(job.sessionId)}
                            >
                              <span className="truncate">{job.title || "Job"}</span>
                              <span className="ml-1.5 text-[10px] uppercase tracking-wide opacity-60">
                                {jobLabel(job.status)}
                              </span>
                            </button>
                            <div className="flex shrink-0 items-center gap-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover/job:opacity-100">
                              {job.sessionId ? (
                                <button
                                  type="button"
                                  className="text-[10px] hover:text-foreground"
                                  onClick={() =>
                                    void TakeOverBotJob(job.id)
                                      .then((sid) => {
                                        refresh();
                                        if (sid) focusSession(sid);
                                      })
                                      .catch(reportErr("Could not take over job"))
                                  }
                                >
                                  Take over
                                </button>
                              ) : null}
                              <button
                                type="button"
                                className="text-[10px] hover:text-destructive"
                                onClick={() =>
                                  void CancelBotJob(job.id)
                                    .then(refresh)
                                    .catch(reportErr("Could not cancel job"))
                                }
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ))}

                        {ended.map((job) => (
                          <div
                            key={job.id}
                            className="group/job flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 text-[12px] text-muted-foreground/75"
                          >
                            <button
                              type="button"
                              className="min-w-0 flex-1 truncate text-left"
                              onClick={() => job.sessionId && focusSession(job.sessionId)}
                            >
                              <span className="truncate">{job.title || "Job"}</span>
                              <span className="ml-1.5 text-[10px] uppercase tracking-wide opacity-60">
                                {jobLabel(job.status)}
                              </span>
                            </button>
                            <button
                              type="button"
                              className="text-[10px] opacity-0 transition-opacity focus-visible:opacity-100 group-focus-within/job:opacity-100 group-hover/job:opacity-100 hover:text-foreground"
                              onClick={() =>
                                void ClearBotJob(job.id)
                                  .then(refresh)
                                  .catch(reportErr("Could not clear job"))
                              }
                            >
                              Clear
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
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
