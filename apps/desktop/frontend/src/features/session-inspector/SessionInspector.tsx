import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SquareStack } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { useBotSpace } from "@/hooks/useBotSpace";
import { botOfTab } from "@/lib/botSpace";
import { readDeviceRecord, writeDeviceJSON } from "@/lib/deviceStore";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { uiStore, useUI } from "@/store/ui";
import { useBots, useGitStatus } from "@/queries";
import { openChangesReview } from "@/features/files";
import { openGitToolkitAt, projectById } from "@/features/git";
import { gitFolder } from "@/lib/checkout";
import { isUnbound } from "@/lib/sessions";
import { InspectorSection } from "./InspectorSection";
import { EnvironmentSection } from "./EnvironmentSection";
import { ContextSection } from "./ContextSection";
import { UsageSection } from "./UsageSection";
import { ChangesSection } from "./ChangesSection";
import { ConnectorsSection } from "./ConnectorsSection";
import { MCP_SIGN_IN, type McpSignInResult } from "./mcpSignIn";
import { useSessionChanges } from "./useSessionChanges";
import { openPullRequest } from "@/features/pull-request";
import { workingSessionId } from "@/lib/workingSession";
import { LiveBotFace, type BotRowData } from "@/features/bots";
import { BotFilesSection } from "./BotFilesSection";
import { BotJobsSection } from "./BotJobsSection";
import { BotMemorySection } from "./BotMemorySection";
import { BotSchedulesSection } from "./BotSchedulesSection";
import { BotSoulSection } from "./BotSoulSection";
import { ProjectDot } from "@/components/project";
import { ChatContext, ChatMcpServers, McpStatus, type ChatContextSnap } from "./api";
import type { ChatMcpServer, InspectorSectionId, McpStatusResult } from "./types";

const COLLAPSE_KEY = "qterm.sessionInspector.collapsed";

function loadCollapsed(): Record<string, boolean> {
  return readDeviceRecord<boolean>(COLLAPSE_KEY);
}

/** Focused-session details: env, context, usage, changes, connectors. */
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
  const git = gitData as
    | { isRepo?: boolean; branch?: string; dirty?: boolean; ahead?: number; behind?: number }
    | undefined;

  const [collapsed, setCollapsed] = useState<Record<string, boolean>>(loadCollapsed);
  const [projectStatus, setProjectStatus] = useState<McpStatusResult | null>(null);
  const [sessionServers, setSessionServers] = useState<ChatMcpServer[] | null>(null);
  const [mcpLoading, setMcpLoading] = useState(false);
  const [context, setContext] = useState<ChatContextSnap | null>(null);

  const projectMcpSeq = useRef(0);
  const sessionMcpSeq = useRef(0);
  const contextSeq = useRef(0);

  const toggle = (id: InspectorSectionId) => {
    setCollapsed((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      writeDeviceJSON(COLLAPSE_KEY, next);
      return next;
    });
  };

  const refreshProjectMcp = useCallback(() => {
    const seq = ++projectMcpSeq.current;
    if (!project?.id) {
      setProjectStatus(null);
      setMcpLoading(false);
      return;
    }
    const adapter = session?.adapterId || session?.agentCli || "";
    setMcpLoading(true);
    void McpStatus(project.id, adapter, true)
      .then((res) => {
        if (projectMcpSeq.current === seq) setProjectStatus(res);
      })
      .catch(() => {
        if (projectMcpSeq.current === seq) {
          setProjectStatus({ supported: false, servers: [], checkedAt: null, error: "Could not check connectors." });
        }
      })
      .finally(() => {
        if (projectMcpSeq.current === seq) setMcpLoading(false);
      });
  }, [project?.id, session?.adapterId, session?.agentCli]);

  const refreshSessionMcp = useCallback(() => {
    const seq = ++sessionMcpSeq.current;
    if (!session?.id || session.view !== "chat") {
      setSessionServers(null);
      return;
    }
    void ChatMcpServers(session.id)
      .then((rows) => {
        if (sessionMcpSeq.current === seq) setSessionServers(Array.isArray(rows) ? rows : null);
      })
      .catch(() => {
        if (sessionMcpSeq.current === seq) setSessionServers(null);
      });
  }, [session?.id, session?.view]);

  const refreshContext = useCallback(() => {
    const seq = ++contextSeq.current;
    if (!session?.id || session.view !== "chat") {
      setContext(null);
      return;
    }
    void ChatContext(session.id)
      .then((snap) => {
        if (contextSeq.current === seq) setContext(snap && typeof snap === "object" ? snap : null);
      })
      .catch(() => {
        if (contextSeq.current === seq) setContext(null);
      });
  }, [session?.id, session?.view]);

  useEffect(() => {
    refreshProjectMcp();
  }, [refreshProjectMcp]);

  useEffect(() => {
    refreshSessionMcp();
  }, [refreshSessionMcp]);

  // Signed in to a server: main has asked the agent about them all again.
  useEffect(() => {
    const projectId = project?.id;
    const adapter = session?.adapterId || session?.agentCli || "";
    if (!projectId) return;
    const off = EventsOn(MCP_SIGN_IN, (r: McpSignInResult) => {
      if (!r?.ok || r.projectId !== projectId || r.adapterId !== adapter) return;
      const seq = ++projectMcpSeq.current;
      void McpStatus(projectId, adapter, false)
        .then((res) => {
          if (projectMcpSeq.current === seq) setProjectStatus(res);
        })
        .catch(() => undefined)
        .finally(() => {
          if (projectMcpSeq.current === seq) setMcpLoading(false);
        });
      refreshSessionMcp();
    });
    return () => {
      off?.();
    };
  }, [project?.id, session?.adapterId, session?.agentCli, refreshSessionMcp]);

  useEffect(() => {
    refreshContext();
    if (!session?.id || session.view !== "chat") return;
    // The event payload is flat: { sessionId, used, max, model }.
    const off = EventsOn(
      "chat:context",
      (ev: { sessionId?: string; used?: number; max?: number; model?: string }) => {
        if (ev?.sessionId !== session.id || typeof ev.max !== "number" || ev.max <= 0) return;
        setContext({ used: ev.used ?? 0, max: ev.max, model: ev.model || undefined });
      }
    );
    return () => {
      off?.();
    };
  }, [session?.id, session?.view, refreshContext]);

  const changes = useSessionChanges({
    sessionId: session?.id ?? "",
    path: gitPath,
    enabled: !!session && !!project?.id && !!gitPath,
    open: !collapsed.changes,
    isRepo: !!git?.isRepo,
    dirty: !!git?.dirty,
  });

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

  const open = (id: InspectorSectionId) => !collapsed[id];
  const repoPath = project ? gitFolder(uiStore.get(), project.id, session.id) : undefined;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-y-auto overscroll-contain">
      <div className="flex items-center gap-2 border-b border-sidebar-border/60 px-3 py-2.5">
        {bot ? <LiveBotFace bot={bot} size={26} /> : null}
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium text-sidebar-foreground">{session.name || "Session"}</div>
          <div className="flex items-center gap-1.5 text-meta text-muted-foreground">
            {project && !bot ? <ProjectDot color={project.color} /> : null}
            <span className="truncate">
              {bot ? bot.purpose || "Bot" : project?.name || (isUnbound(session.projectId) ? "Home" : "Project")}
            </span>
          </div>
        </div>
      </div>

      {bot ? (
        <>
          <InspectorSection id="bot-soul" title="Soul" open={open("bot-soul")} onToggle={() => toggle("bot-soul")}>
            <BotSoulSection key={bot.id} bot={bot} />
          </InspectorSection>
          <InspectorSection id="bot-jobs" title="Jobs" open={open("bot-jobs")} onToggle={() => toggle("bot-jobs")}>
            <BotJobsSection botId={bot.id} botSessionId={session.id} />
          </InspectorSection>
          <InspectorSection
            id="bot-schedules"
            title="Schedules"
            open={open("bot-schedules")}
            onToggle={() => toggle("bot-schedules")}
          >
            <BotSchedulesSection sessionId={session.id} />
          </InspectorSection>
          <InspectorSection
            id="bot-memory"
            title="Memory"
            open={open("bot-memory")}
            onToggle={() => toggle("bot-memory")}
          >
            <BotMemorySection key={bot.id} botId={bot.id} botName={bot.name} botSessionId={session.id} />
          </InspectorSection>
          <InspectorSection
            id="bot-files"
            title="Files"
            open={open("bot-files")}
            onToggle={() => toggle("bot-files")}
          >
            <BotFilesSection key={bot.id} botId={bot.id} botName={bot.name} botSessionId={session.id} />
          </InspectorSection>
        </>
      ) : null}

      <InspectorSection
        id="environment"
        title="Environment"
        open={open("environment")}
        onToggle={() => toggle("environment")}
        summary={session.adapterId || session.agentCli || undefined}
      >
        <EnvironmentSection
          session={session}
          projectName={project?.name}
          branch={git?.isRepo ? git.branch : undefined}
        />
      </InspectorSection>

      <InspectorSection
        id="context"
        title="Context"
        open={open("context")}
        onToggle={() => toggle("context")}
      >
        <ContextSection
          sessionId={session.view === "chat" ? session.id : null}
          model={context?.model}
          used={context && context.max > 0 ? context.used : null}
          max={context && context.max > 0 ? context.max : null}
        />
      </InspectorSection>

      <InspectorSection id="usage" title="Usage" open={open("usage")} onToggle={() => toggle("usage")}>
        <UsageSection
          adapterId={session.adapterId || session.agentCli || ""}
          onOpenUsage={() => uiStore.set({ usageModalOpen: true })}
        />
      </InspectorSection>

      {/* A bot has no repository, so nothing of its own to review. */}
      {bot ? null : (
        <InspectorSection
          id="changes"
          title="Changes"
          open={open("changes")}
          onToggle={() => toggle("changes")}
          summary={changes.summary}
        >
          <ChangesSection
            isRepo={!!git?.isRepo}
            canOpenGit={!!project?.id}
            dirty={!!git?.dirty}
            branch={git?.branch}
            ahead={git?.ahead}
            behind={git?.behind}
            branchPR={changes.branch}
            branchRaised={changes.branchRaised}
            otherPRs={changes.others}
            stats={changes.stats}
            uncommitted={changes.uncommitted}
            onOpenPR={(number) => {
              if (project?.id) openPullRequest(project.id, number, session.id);
            }}
            onOpenReview={() => {
              if (project?.id) openChangesReview(project.id, repoPath);
            }}
            onOpenGit={() => {
              if (!project?.id) return;
              void openGitToolkitAt(
                { projectId: project.id, paneId: `project:${project.id}`, view: "main" },
                session.id
              );
            }}
          />
        </InspectorSection>
      )}

      <InspectorSection
        id="connectors"
        title="Connectors"
        open={open("connectors")}
        onToggle={() => toggle("connectors")}
        summary={
          projectStatus?.supported
            ? `${projectStatus.servers.length} listed`
            : sessionServers?.length
              ? `${sessionServers.length} live`
              : undefined
        }
      >
        <ConnectorsSection
          sessionId={session.view === "chat" ? session.id : null}
          placeId={session.id}
          projectId={project?.id || ""}
          adapterId={session.adapterId || session.agentCli || ""}
          projectStatus={projectStatus}
          sessionServers={sessionServers}
          loading={mcpLoading}
          onRefresh={refreshProjectMcp}
          onSessionRefresh={refreshSessionMcp}
        />
      </InspectorSection>
    </div>
  );
}
