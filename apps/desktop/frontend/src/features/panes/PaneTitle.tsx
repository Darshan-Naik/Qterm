import { useEffect, useRef, useState } from "react";
import { renameSession } from "@/lib/sessionRename";
import { uiStore, useUI } from "@/store/ui";
import { LiveBotFace } from "@/features/bots/LiveBotFace";
import { useBots } from "@/queries";
import { cn } from "@/lib/utils";
import { WithTooltip } from "@/components/ui/tooltip";
import { AgentIcon, agentLabel } from "@/features/sidebar/AgentIcon";
import { NewChatTabTitle } from "@/features/new-chat/NewChatTabTitle";
import { isNewChatTab } from "@/features/new-chat/newChatTab";
import { ScheduleTabTitle } from "@/features/schedules/ScheduleTabTitle";
import { OrchestratorTabTitle } from "@/features/orchestrators/OrchestratorTabTitle";
import { parsePanelTab } from "@/lib/panelTabs";
import { parseWorkspaceTab } from "@/lib/workspaceTabs";
import { LockMark } from "@/features/managed/LockMark";
import { useSessionLocks } from "@/features/sidebar/SessionLocks";
import { PanelTabTitle } from "./PanelTabTitle";

export const RENAME_SESSION_EVENT = "qterm:rename-session";

export function requestSessionRename(sessionId: string) {
  window.dispatchEvent(new CustomEvent(RENAME_SESSION_EVENT, { detail: sessionId }));
}

export function PaneTitle({
  sessionId,
  active = false,
  focused = false,
  italic = false,
  onPromotePreview,
}: {
  sessionId: string;
  active?: boolean;
  focused?: boolean;
  italic?: boolean;
  onPromotePreview?: () => void;
}) {
  const name = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.name || "Session");
  const botId = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.botId || "");
  const agent = useUI((s) => {
    const live = s.sessionAgents[sessionId];
    if (live) return live;
    const sess = s.sessions.find((x) => x.id === sessionId);
    return sess?.adapterId || sess?.agentCli || "";
  });
  const { data: bots } = useBots();
  // A bot's chat wears the bot's face, and is renamed by editing the bot.
  const bot = botId ? bots?.find((b) => b.sessionId === sessionId) : undefined;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onRename = (e: Event) => {
      const targetId = (e as CustomEvent<string>).detail;
      if (targetId !== sessionId) return;
      // Edit inline in the pane header while the left sidebar is hidden.
      const st = uiStore.get();
      if (st.sidebars.left === "hidden") {
        setDraft(st.sessions.find((x) => x.id === sessionId)?.name || "Session");
        setEditing(true);
      }
    };
    window.addEventListener(RENAME_SESSION_EVENT, onRename);
    return () => window.removeEventListener(RENAME_SESSION_EVENT, onRename);
  }, [sessionId]);

  useEffect(() => {
    if (!editing) return;
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
  }, [editing]);

  const commit = () => {
    setEditing(false);
    void renameSession(sessionId, draft);
  };

  if (isNewChatTab(sessionId)) return <NewChatTabTitle />;
  const workspaceTab = parseWorkspaceTab(sessionId);
  if (workspaceTab?.kind === "orchestrator") return <OrchestratorTabTitle orchestratorId={workspaceTab.id} />;
  if (workspaceTab?.kind === "schedule") return <ScheduleTabTitle scheduleId={workspaceTab.id} />;
  const panelTab = parsePanelTab(sessionId);
  if (panelTab) return <PanelTabTitle tabId={sessionId} tab={panelTab} />;

  if (editing) {
    return (
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <AgentIcon agent={agent || undefined} className="size-3.5 shrink-0" />
        <input
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => commit()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter") {
              e.preventDefault();
              commit();
            } else if (e.key === "Escape") {
              e.preventDefault();
              setEditing(false);
            }
          }}
          className="h-5.5 w-32 min-w-0 flex-1 rounded border border-primary/50 bg-background px-1.5 text-xs text-foreground outline-none"
          aria-label="Session name"
        />
      </div>
    );
  }

  return (
    <span
      className={cn(
        "flex min-w-0 flex-1 items-center gap-3 text-left text-xs leading-4",
        !focused && !active && "text-inherit"
      )}
      title={name}
      onDoubleClick={(e) => {
        e.stopPropagation();
        if (italic && onPromotePreview) {
          onPromotePreview();
          return;
        }
        if (bot) return;
        setDraft(name);
        setEditing(true);
      }}
    >
      {bot ? (
        <LiveBotFace bot={bot} size={18} />
      ) : agent ? (
        <WithTooltip label={agentLabel(agent)} side="bottom">
          <span className="inline-flex shrink-0">
            <AgentIcon agent={agent} className="size-3.5" />
          </span>
        </WithTooltip>
      ) : (
        <AgentIcon className="size-3.5 shrink-0 text-muted-foreground" />
      )}
      <span className={cn("min-w-0 flex-1 truncate", italic && "pr-0.5 italic text-muted-foreground")}>
        {name}
      </span>
      <TabLock sessionId={sessionId} />
    </span>
  );
}

/** On a session a bot or a team runs. Its own chat, and a lead's, are how one talks to them. */
function TabLock({ sessionId }: { sessionId: string }) {
  const lock = useSessionLocks().get(sessionId);
  return lock?.ownerSessionId ? <LockMark owner={lock.owner} color={lock.color} /> : null;
}
