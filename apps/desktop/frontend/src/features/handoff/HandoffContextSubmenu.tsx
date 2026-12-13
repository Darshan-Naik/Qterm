import { useMemo } from "react";
import { ArrowRightLeft } from "lucide-react";
import {
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from "@/components/ui/context-menu";
import { AgentIcon, agentLabel } from "@/features/sidebar/AgentIcon";
import { handOffToExistingSession, handOffToNewSession } from "@/lib/sessionArchive";
import { useAgentCLIs } from "@/queries";
import { useUI } from "@/store/ui";

type CLIEntry = {
  id: string;
  name?: string;
  installed?: boolean;
  available?: boolean;
};

/**
 * Direct submenu for handing a session's context over to a new session with any
 * available agent, or to another live agent session in the same project.
 */
export function HandoffContextSubmenu({ sourceId }: { sourceId: string }) {
  const sessions = useUI((s) => s.sessions);
  const sessionAgents = useUI((s) => s.sessionAgents);
  const { data: clisData } = useAgentCLIs();
  const source = sessions.find((s) => s.id === sourceId);

  const agents = useMemo(() => {
    const list = (clisData as CLIEntry[] | undefined) || [];
    return list.filter((c) => c.id && c.id !== "plain" && (c.installed || c.available));
  }, [clisData]);

  const otherSessions = useMemo(() => {
    if (!source) return [];
    return sessions.filter(
      (other) =>
        other.id !== source.id &&
        (other.kind === "agent" || !!other.adapterId || !!other.agentCli) &&
        (other.projectId || "") === (source.projectId || "")
    );
  }, [sessions, source]);

  if (!source) return null;

  return (
    <ContextMenuSub>
      <ContextMenuSubTrigger>
        <ArrowRightLeft className="size-3.5 opacity-70" />
        <span>Hand off to</span>
      </ContextMenuSubTrigger>
      <ContextMenuSubContent className="max-h-80 min-w-[14rem] overflow-y-auto">
        {agents.length > 0 ? (
          agents.map((agent) => (
            <ContextMenuItem
              key={agent.id}
              onClick={() => void handOffToNewSession(sourceId, agent.id)}
            >
              <AgentIcon agent={agent.id} className="size-3.5 shrink-0" />
              <span className="min-w-0 flex-1 truncate">
                New {agent.name || agentLabel(agent.id)} session
              </span>
            </ContextMenuItem>
          ))
        ) : (
          <ContextMenuItem onClick={() => void handOffToNewSession(sourceId)}>
            <ArrowRightLeft className="size-3.5 opacity-70" />
            <span>New session</span>
          </ContextMenuItem>
        )}

        {otherSessions.length > 0 ? (
          <>
            <ContextMenuSeparator />
            {otherSessions.map((other) => {
              const agent =
                sessionAgents[other.id] || other.adapterId || other.agentCli || undefined;
              return (
                <ContextMenuItem
                  key={other.id}
                  onClick={() => void handOffToExistingSession(sourceId, other.id)}
                >
                  <AgentIcon agent={agent} className="size-3.5 shrink-0" />
                  <span className="min-w-0 flex-1 truncate" title={other.name}>
                    {other.name}
                  </span>
                </ContextMenuItem>
              );
            })}
          </>
        ) : null}
      </ContextMenuSubContent>
    </ContextMenuSub>
  );
}
