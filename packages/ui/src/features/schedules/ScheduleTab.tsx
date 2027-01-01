import { useEffect, useMemo, useRef, useState } from "react";
import { ArchiveRestore, ArrowUpRight, CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { ChatPanel } from "@/features/chat/ChatPanel";
import { projectAccent } from "@/lib/projectColors";
import { unarchiveSession } from "@/lib/sessionArchive";
import { focusSession, isUnbound } from "@/lib/sessions";
import { scheduleTabId } from "@/lib/workspaceTabs";
import { botOfSchedule } from "@/features/bots/schedules";
import { useSchedules, useBots } from "@/queries";
import { useUI } from "@/store/ui";
import { ScheduleDetail } from "./ScheduleDetail";
import type { Schedule } from "./types";

/**
 * One schedule's tab: its detail on the left and, beside it, the chat of
 * the run picked in its history.
 */
export function ScheduleTab({ scheduleId, paneId }: { scheduleId: string; paneId: string }) {
  const { data } = useSchedules();
  const { data: bots } = useBots();
  const schedule = useMemo(
    () => ((data as Schedule[] | undefined) || []).find((a) => a.id === scheduleId),
    [data, scheduleId]
  );
  const project = useUI((s) => s.projects.find((p) => p.id === schedule?.projectId));
  const sessions = useUI((s) => s.sessions);
  const archivedSessions = useUI((s) => s.archivedSessions);
  const [now, setNow] = useState(() => Date.now());
  const [picked, setPicked] = useState<string | null>(null);
  const sidePaneRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => setPicked(null), [scheduleId]);

  if (!schedule) {
    return (
      <div className="size-full bg-panel">
        {data ? <EmptyState icon={CalendarClock} title="This schedule no longer exists" /> : null}
      </div>
    );
  }

  const sessionId = picked || schedule.sessionId || schedule.runs?.[0]?.sessionId || null;
  const session = sessionId ? sessions.find((s) => s.id === sessionId) : undefined;
  const archived = !session && sessionId ? archivedSessions.find((s) => s.id === sessionId) : undefined;
  const bot = botOfSchedule(bots ?? [], schedule);
  const projectName = bot?.name || project?.name || (isUnbound(schedule.projectId) ? "Home" : "Project");

  const openRunSession = (id: string) => {
    if (sessions.some((s) => s.id === id)) {
      void focusSession(id);
      return;
    }
    if (archivedSessions.some((s) => s.id === id)) {
      void unarchiveSession(id);
    }
  };

  const selectRunSession = (id: string) => {
    setPicked(id);
    // On narrow widths the side-by-side pane is hidden, so clicking a run opens its session directly.
    if (!sidePaneRef.current || sidePaneRef.current.offsetParent === null) {
      openRunSession(id);
    }
  };

  return (
    <div className="@container/schedule flex size-full min-h-0 bg-panel">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col @4xl/schedule:w-[min(46rem,55%)] @4xl/schedule:flex-none @4xl/schedule:border-r @4xl/schedule:border-border/60">
        <ScheduleDetail
          schedule={schedule}
          projectName={projectName}
          projectColor={bot?.color || (project ? projectAccent(project.color) : undefined)}
          now={now}
          selectedSessionId={sessionId}
          onSelectSession={selectRunSession}
          onOpenSession={
            session
              ? () => void focusSession(session.id)
              : archived
                ? () => void unarchiveSession(archived.id)
                : undefined
          }
        />
      </div>
      {/* Beside it only where both can be read; else its session opens in a tab. */}
      <div ref={sidePaneRef} className="hidden min-h-0 min-w-0 flex-1 flex-col @4xl/schedule:flex">
        {session ? (
          <>
            <div className="flex h-8 shrink-0 items-center gap-2 border-b border-border/60 px-3 text-xs">
              <span className="min-w-0 truncate font-medium">{session.name}</span>
              <div className="flex-1" />
              <IconButton label="Open in its own tab" onClick={() => void focusSession(session.id)}>
                <ArrowUpRight />
              </IconButton>
            </div>
            <div className="min-h-0 flex-1">
              {session.view === "chat" ? (
                <ChatPanel
                  key={session.id}
                  sessionId={session.id}
                  paneId={paneId}
                  focusId={scheduleTabId(schedule.id)}
                />
              ) : (
                <div className="flex size-full items-center justify-center text-xs text-muted-foreground">
                  Runs in a terminal. Open it in a tab.
                </div>
              )}
            </div>
          </>
        ) : archived ? (
          <div className="flex size-full flex-col items-center justify-center gap-2.5 text-xs text-muted-foreground">
            <span>That run&apos;s session is archived.</span>
            <Button size="sm" variant="secondary" onClick={() => void unarchiveSession(archived.id)}>
              <ArchiveRestore className="size-3.5" /> Restore and open
            </Button>
          </div>
        ) : (
          <div className="flex size-full items-center justify-center text-xs text-muted-foreground">
            {sessionId ? "That run's session is archived or gone." : "No run yet."}
          </div>
        )}
      </div>
    </div>
  );
}
