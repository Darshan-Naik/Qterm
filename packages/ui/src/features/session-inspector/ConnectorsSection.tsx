import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { ChatMcpServers } from "@/features/mcp/api";
import { groupServers, mergeServers, serverKey, serversSummary } from "@/features/mcp/liveServers";
import { McpServerRow } from "@/features/mcp/McpServerRow";
import { useMcpStatus } from "@/features/mcp/useMcpStatus";
import { useServerActions } from "@/features/mcp/useServerActions";
import { openAgentTools } from "@/features/settings/openAgentTools";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { ConfiguredServers } from "./ConfiguredServers";
import { useRefresh } from "./inspectorContext";
import { InspectorSection } from "./InspectorSection";
import { MCP_SIGN_IN, type McpSignInResult } from "./mcpSignIn";
import { headerButton } from "./styles";
import type { ChatMcpServer, McpServerKind } from "./types";

/** Shown of each group before its "N more". */
const SHOWN = 5;

type Props = {
  /** The live chat, when the session is one. */
  chatId: string | null;
  /** The session shown, chat or terminal: where its agent runs. */
  sessionId: string;
  projectId: string;
  projectPath: string;
  adapterId: string;
};

/** How a chat's own connections to its tool servers are doing; null until known, or without a chat. */
function useChatServers(chatId: string | null) {
  const [servers, setServers] = useState<ChatMcpServer[] | null>(null);
  const seq = useRef(0);
  const read = useCallback(async () => {
    const id = ++seq.current;
    const rows = chatId ? await ChatMcpServers(chatId).catch(() => null) : null;
    if (seq.current === id) setServers(Array.isArray(rows) ? rows : null);
  }, [chatId]);
  useEffect(() => {
    void read();
    if (!chatId) return;
    const off = EventsOn(MCP_SIGN_IN, (r: McpSignInResult) => {
      if (r?.ok) void read();
    });
    return () => off?.();
  }, [chatId, read]);
  return { servers, read };
}

/** The agent's tool servers by where they come from, what needs the user first. */
export function ConnectorsSection({ chatId, sessionId, projectId, projectPath, adapterId }: Props) {
  const { status, loading, failed, recheck } = useMcpStatus(projectId, adapterId);
  const inChat = useChatServers(chatId);
  const [open, setOpen] = useState<string | null>(null);
  const [whole, setWhole] = useState<Partial<Record<McpServerKind, boolean>>>({});
  useRefresh(() => Promise.all([recheck(), inChat.read()]));

  const servers = useMemo(() => mergeServers(status?.servers, inChat.servers), [status, inChat.servers]);
  const groups = useMemo(() => groupServers(servers), [servers]);
  const actionsFor = useServerActions({
    chatId,
    sessionId,
    projectId,
    adapterId,
    hasLogs: !!status?.hasLogs,
    onChanged: () => void Promise.all([recheck(), inChat.read()]),
  });

  const hasAgent = adapterId !== "" && adapterId !== "plain";
  const checking = servers.length === 0 && loading;
  const configuredOnly = servers.length === 0 && !checking && !!status && !status.supported;
  const error = status?.error || (failed && !status ? "Could not check connectors." : "");
  const summary = checking ? "Checking…" : servers.length > 0 ? serversSummary(servers) : undefined;

  return (
    <InspectorSection
      id="connectors"
      summary={summary}
      action={
        hasAgent ? (
          <button type="button" className={headerButton} onClick={() => openAgentTools(adapterId)}>
            Manage
          </button>
        ) : null
      }
    >
      {error ? <p className="text-meta text-destructive">{error}</p> : null}
      {checking ? (
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="size-3 animate-spin" />
          Checking connectors…
        </p>
      ) : configuredOnly ? (
        <ConfiguredServers adapterId={adapterId} projectPath={projectPath} />
      ) : servers.length === 0 && !error ? (
        <p className="text-xs text-muted-foreground">
          {hasAgent ? "No MCP servers set up for this agent." : "No agent in this terminal."}
        </p>
      ) : null}
      {groups.map(({ kind, label, servers: own, problems }) => (
        <div key={kind}>
          <div className="flex items-center gap-1.5 pb-0.5 text-meta font-semibold uppercase tracking-[0.1em] text-muted-foreground">
            {label}
            <span className="font-normal normal-case tabular-nums tracking-normal">{own.length}</span>
            {problems > 0 ? (
              <span className="font-normal normal-case tracking-normal text-status-waiting">
                · {problems} to reconnect
              </span>
            ) : null}
          </div>
          <ul>
            {(whole[kind] ? own : own.slice(0, SHOWN)).map((server) => {
              const key = serverKey(server);
              return (
                <McpServerRow
                  key={key}
                  server={server}
                  actions={actionsFor(server)}
                  open={open === key}
                  onOpen={() => setOpen(open === key ? null : key)}
                />
              );
            })}
          </ul>
          {own.length > SHOWN ? (
            <button
              type="button"
              className={`${headerButton} -ml-1.5`}
              onClick={() => setWhole((now) => ({ ...now, [kind]: !now[kind] }))}
            >
              {whole[kind] ? "Show fewer" : `${own.length - SHOWN} more`}
            </button>
          ) : null}
        </div>
      ))}
    </InspectorSection>
  );
}
