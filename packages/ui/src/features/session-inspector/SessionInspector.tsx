import { useMemo, type ReactNode } from "react";
import { Pencil, RefreshCw, SquareStack } from "lucide-react";
import { Reorder } from "motion/react";
import { EmptyState } from "@/components/ui/empty-state";
import { IconButton } from "@/components/ui/icon-button";
import { ProjectDot } from "@/components/project";
import { LiveBotFace, type BotRowData } from "@/features/bots";
import { projectById } from "@/features/git";
import { useBotSpace } from "@/hooks/useBotSpace";
import { botOfTab } from "@/lib/botSpace";
import { isUnbound } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { dispatchEditBot } from "@/lib/workspaceEvents";
import { workingSessionId } from "@/lib/workingSession";
import { useBots, useGitStatus } from "@/queries";
import { useUI } from "@/store/ui";
import { BotFilesSection } from "./BotFilesSection";
import { BotJobsSection } from "./BotJobsSection";
import { BotMemorySection } from "./BotMemorySection";
import { BotSchedulesSection } from "./BotSchedulesSection";
import { BotSoulSection } from "./BotSoulSection";
import { ChangesSection } from "./ChangesSection";
import { ConnectorsSection } from "./ConnectorsSection";
import { ContextSection } from "./ContextSection";
import { EnvironmentSection } from "./EnvironmentSection";
import { InspectorContext } from "./inspectorContext";
import type { InspectorSectionId, SessionGit } from "./types";
import { UsageSection } from "./UsageSection";
import { useRefreshers } from "./useRefreshers";
import { useSectionLayout } from "./useSectionLayout";

/**
 * What the session in front is working with: where it runs, how full its
 * context is, what it changed, which tools it has, and for a bot who it is.
 */
export function SessionInspector() {
  const focusedTabId = useUI((s) => s.focusedSessionId);
  const workingId = useUI(workingSessionId);
  const sessions = useUI((s) => s.sessions);
  const projects = useUI((s) => s.projects);
  const space = useBotSpace();
  const tabBot = useMemo(() => botOfTab(focusedTabId, space), [focusedTabId, space]);
  // With a bot's file or schedule in front, keep the inspector on that bot.
  const focusedSessionId = useMemo(() => {
    if (tabBot && !sessions.some((s) => s.id === focusedTabId)) {
      const workingBelongsToBot =
        workingId && botOfTab(workingId, space)?.id === tabBot.id;
      return workingBelongsToBot ? workingId : (tabBot.sessionId ?? workingId);
    }
    return workingId;
  }, [tabBot, focusedTabId, workingId, sessions, space]);

  const session = useMemo(
    () => sessions.find((s) => s.id === focusedSessionId) ?? null,
    [sessions, focusedSessionId]
  );
  const project = useMemo(() => {
    if (!session || isUnbound(session.projectId)) return null;
    return projects.find((p) => p.id === session.projectId) ?? projectById(session.projectId) ?? null;
  }, [session, projects]);

  const { data: botsData } = useBots();
  const bot = useMemo(() => {
    if (!session) return null;
    return ((botsData as BotRowData[] | undefined) ?? []).find((b) => b.sessionId === session.id) ?? null;
  }, [botsData, session]);

  const gitPath = session?.cwd || project?.path || "";
  const { data: gitData } = useGitStatus(gitPath || undefined);
  const git = gitData as SessionGit | undefined;

  // A bot has no repository, so nothing of its own to review.
  const { shown, setShown, layout } = useSectionLayout((id) => (id.startsWith("bot-") ? !!bot : !(bot && id === "changes")));
  const { onRefresh, refresh, refreshing } = useRefreshers();
  const inspector = useMemo(() => ({ ...layout, onRefresh }), [layout, onRefresh]);

  if (!session) {
    return (
      <div className="p-3">
        <EmptyState
          look="compact"
          icon={SquareStack}
          title="No session focused"
          description="Focus a session to inspect its details."
        />
      </div>
    );
  }

  const chatId = session.view === "chat" ? session.id : null;
  const adapterId = session.adapterId || session.agentCli || "";

  const section = (id: InspectorSectionId): ReactNode => {
    switch (id) {
      case "bot-soul":
        return bot && <BotSoulSection key={`${id}:${bot.id}`} bot={bot} />;
      case "bot-jobs":
        return bot && <BotJobsSection key={id} botId={bot.id} botSessionId={session.id} />;
      case "bot-schedules":
        return bot && <BotSchedulesSection key={id} sessionId={session.id} />;
      case "bot-memory":
        return (
          bot && <BotMemorySection key={`${id}:${bot.id}`} botId={bot.id} botName={bot.name} botSessionId={session.id} />
        );
      case "bot-files":
        return (
          bot && <BotFilesSection key={`${id}:${bot.id}`} botId={bot.id} botName={bot.name} botSessionId={session.id} />
        );
      case "environment":
        return <EnvironmentSection key={id} session={session} project={project} git={git} isBot={!!bot} />;
      case "context":
        return <ContextSection key={`${id}:${session.id}`} sessionId={chatId} />;
      case "usage":
        return <UsageSection key={id} adapterId={adapterId} accountId={session.accountId} />;
      case "changes":
        return (
          <ChangesSection key={id} sessionId={session.id} projectId={project?.id ?? null} path={gitPath} git={git} />
        );
      case "connectors":
        return (
          <ConnectorsSection
            key={`${id}:${session.id}`}
            chatId={chatId}
            sessionId={session.id}
            projectId={project?.id ?? ""}
            projectPath={project?.path ?? ""}
            adapterId={adapterId}
          />
        );
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-sidebar-border/60 px-3 py-2.5">
        {bot ? <LiveBotFace bot={bot} size={26} /> : null}
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-sidebar-foreground">{session.name || "Session"}</div>
          <div className="flex items-center gap-1.5 text-meta text-muted-foreground">
            {project && !bot ? <ProjectDot color={project.color} /> : null}
            <span className="truncate" title={bot?.purpose}>
              {bot ? bot.purpose || "Bot" : project?.name || (isUnbound(session.projectId) ? "Home" : "Project")}
            </span>
          </div>
        </div>
        {bot ? (
          <IconButton label="Edit bot" onClick={() => dispatchEditBot(bot.id)}>
            <Pencil />
          </IconButton>
        ) : null}
        <IconButton label="Refresh" className="-mr-1" disabled={refreshing} onClick={() => void refresh()}>
          <RefreshCw className={cn(refreshing && "animate-spin")} />
        </IconButton>
      </div>

      <InspectorContext.Provider value={inspector}>
        <Reorder.Group
          as="div"
          axis="y"
          values={shown}
          onReorder={setShown}
          layoutScroll
          className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain"
        >
          {shown.map(section)}
        </Reorder.Group>
      </InspectorContext.Provider>
    </div>
  );
}
