import { useEffect, useMemo, useState } from "react";
import { ArrowUpRight, CalendarClock } from "lucide-react";
import { ChatPanel } from "@/features/chat/ChatPanel";
import { projectAccent } from "@/lib/projectColors";
import { providerLabel } from "@/lib/providers";
import { focusSession, isUnbound } from "@/lib/sessions";
import { automationTabId } from "@/lib/workspaceTabs";
import { botOfAutomation } from "@/features/bots/schedules";
import { useAutomations, useBots } from "@/queries";
import { useUI } from "@/store/ui";
import { AutomationDetail } from "./AutomationDetail";
import type { Automation } from "./types";

/**
 * One automation's tab: its detail on the left and, beside it, the chat of
 * the run picked in its history.
 */
export function AutomationTab({ automationId, paneId }: { automationId: string; paneId: string }) {
  const { data } = useAutomations();
  const { data: bots } = useBots();
  const automation = useMemo(
    () => ((data as Automation[] | undefined) || []).find((a) => a.id === automationId),
    [data, automationId]
  );
  const project = useUI((s) => s.projects.find((p) => p.id === automation?.projectId));
  const sessions = useUI((s) => s.sessions);
  const [now, setNow] = useState(() => Date.now());
  const [picked, setPicked] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => setPicked(null), [automationId]);

  if (!automation) {
    return (
      <div className="flex size-full flex-col items-center justify-center gap-3 bg-panel text-center">
        {data ? (
          <>
            <CalendarClock className="size-7 text-muted-foreground/50" />
            <p className="text-[12.5px] text-muted-foreground">This automation is gone.</p>
          </>
        ) : null}
      </div>
    );
  }

  const sessionId = picked || automation.sessionId || automation.runs?.[0]?.sessionId || null;
  const session = sessionId ? sessions.find((s) => s.id === sessionId) : undefined;
  const bot = botOfAutomation(bots ?? [], automation);
  const projectName = bot?.name || project?.name || (isUnbound(automation.projectId) ? "Home" : "Project");

  const agentId = bot?.adapterId || automation.adapterId;

  return (
    <div className="flex size-full min-h-0 bg-panel">
      <div className="flex min-h-0 w-[min(46rem,55%)] shrink-0 flex-col border-r border-border/70">
        <AutomationDetail
          automation={automation}
          projectName={projectName}
          projectColor={bot?.color || (project ? projectAccent(project.color) : undefined)}
          agentName={agentId ? providerLabel(agentId) : "Default agent"}
          now={now}
          selectedSessionId={sessionId}
          onSelectSession={setPicked}
        />
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {session ? (
          <>
            <div className="flex h-8 shrink-0 items-center gap-2 border-b border-border/60 px-3 text-[11.5px]">
              <span className="min-w-0 truncate font-medium">{session.name}</span>
              <div className="flex-1" />
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-muted-foreground hover:text-foreground"
                onClick={() => void focusSession(session.id)}
              >
                Open in tab
                <ArrowUpRight className="size-3" />
              </button>
            </div>
            <div className="min-h-0 flex-1">
              {session.view === "chat" ? (
                <ChatPanel
                  key={session.id}
                  sessionId={session.id}
                  paneId={paneId}
                  focusId={automationTabId(automation.id)}
                />
              ) : (
                <div className="flex size-full items-center justify-center text-[12px] text-muted-foreground">
                  Runs in a terminal. Open it in a tab.
                </div>
              )}
            </div>
          </>
        ) : (
          <div className="flex size-full items-center justify-center text-[12px] text-muted-foreground">
            {sessionId ? "That run's session is archived or gone." : "No run yet."}
          </div>
        )}
      </div>
    </div>
  );
}
