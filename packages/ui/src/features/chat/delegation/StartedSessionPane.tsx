import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { useUI } from "@/store/ui";
import { SessionSidePane } from "../SessionSidePane";
import { useStartedLook } from "./useStartedLook";

/** A session the agent started, open beside the conversation that started it. */
export function StartedSessionPane({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const session = useUI((s) => s.sessions.find((x) => x.id === sessionId));
  const look = useStartedLook(sessionId);
  return (
    <SessionSidePane
      sessionId={sessionId}
      title={session?.name || "Session"}
      icon={<AgentIcon agent={session?.adapterId} className="size-3.5 shrink-0" />}
      status={look}
      projectId={session?.projectId}
      gone="This session is closed."
      onClose={onClose}
    />
  );
}
