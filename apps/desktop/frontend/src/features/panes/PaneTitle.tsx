import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { RenameSession } from "../../../wailsjs/go/main/App";
import { uiStore, useUI } from "@/store/ui";
import { LiveBotFace } from "@/features/bots/LiveBotFace";
import { useBots } from "@/queries";
import { cn } from "@/lib/utils";
import { WithTooltip } from "@/components/ui/tooltip";
import { AgentIcon, agentLabel } from "@/features/sidebar/AgentIcon";
import { NewChatTabTitle } from "@/features/new-chat/NewChatTabTitle";
import { isNewChatTab } from "@/features/new-chat/newChatTab";
import { AutomationTabTitle } from "@/features/automations/AutomationTabTitle";
import { TeamTabTitle } from "@/features/teams/TeamTabTitle";
import { parseWorkspaceTab } from "@/lib/workspaceTabs";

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
  // Select sessions (not a prop-dependent slice) because qortex-store-react caches by store ref.
  const sessions = useUI((s) => s.sessions);
  const sessionAgents = useUI((s) => s.sessionAgents);
  const activeSession = sessions.find((x) => x.id === sessionId);
  const agent = sessionAgents[sessionId] || activeSession?.adapterId || activeSession?.agentCli || "";
  const name = activeSession?.name || "Session";
  const { data: bots } = useBots();
  // A bot's chat wears the bot's face, and is renamed by editing the bot.
  const bot = activeSession?.botId ? bots?.find((b) => b.sessionId === sessionId) : undefined;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onRename = (e: Event) => {
      const targetId = (e as CustomEvent<string>).detail;
      if (targetId !== sessionId) return;
      // Edit inline in the pane header when the left sidebar is hidden or in Zen mode.
      const st = uiStore.get();
      if (st.zenMode || !st.sidebarOpen) {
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

  const commit = async () => {
    setEditing(false);
    const next = draft.trim();
    if (!next || next === name) return;
    try {
      if (!(await RenameSession(sessionId, next))) throw new Error("This session can’t be renamed here.");
      uiStore.set({
        sessions: uiStore.get().sessions.map((s) => (s.id === sessionId ? { ...s, name: next } : s)),
      });
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not rename session"));
    }
  };

  if (isNewChatTab(sessionId)) return <NewChatTabTitle />;
  const workspaceTab = parseWorkspaceTab(sessionId);
  if (workspaceTab?.kind === "team") return <TeamTabTitle teamId={workspaceTab.id} />;
  if (workspaceTab?.kind === "automation") return <AutomationTabTitle automationId={workspaceTab.id} />;

  if (editing) {
    return (
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <AgentIcon agent={agent || undefined} className="size-3.5 shrink-0" />
        <input
          ref={inputRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => void commit()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter") {
              e.preventDefault();
              void commit();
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
      <span className={cn("min-w-0 flex-1 truncate", italic && "italic text-muted-foreground")}>
        {name}
      </span>
    </span>
  );
}
