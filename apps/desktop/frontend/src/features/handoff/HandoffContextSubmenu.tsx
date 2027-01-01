import { useMemo } from "react";
import { ArrowRightLeft } from "lucide-react";
import {
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from "@/components/ui/context-menu";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { collectOrchestratorSessionIds, useOrchestratorsData } from "@/features/orchestrators/useOrchestrators";
import { handOffToExistingSession, handOffToNewSession } from "@/lib/sessionArchive";
import { useAgentAdapters } from "@/hooks/useAgentAdapters";
import { machineOfPath } from "@/lib/machineNames";
import { useUI } from "@/store/ui";

/**
 * Direct submenu for handing a session's context over to a new session with any
 * available agent, or to another live agent session in the same project.
 */
export function HandoffContextSubmenu({ sourceId }: { sourceId: string }) {
  const sessions = useUI((s) => s.sessions);
  const sessionAgents = useUI((s) => s.sessionAgents);
  const { orchestrators } = useOrchestratorsData();
  const teamSessions = useMemo(() => collectOrchestratorSessionIds(orchestrators), [orchestrators]);
  const source = sessions.find((s) => s.id === sourceId);
  const agents = useAgentAdapters(true, machineOfPath(source?.cwd)).filter((a) => a.installed);

  const otherSessions = useMemo(() => {
    if (!source) return [];
    return sessions.filter(
      (other) =>
        other.id !== source.id &&
        !other.botId &&
        !other.keptBy &&
        !other.botRun?.readOnly &&
        !teamSessions.has(other.id) &&
        (other.kind === "agent" || !!other.adapterId || !!other.agentCli) &&
        (other.projectId || "") === (source.projectId || "")
    );
  }, [sessions, source, teamSessions]);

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
                New {agent.name} session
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
