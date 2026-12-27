import { useMemo } from "react";
import { SessionSidePane } from "@/features/chat/SessionSidePane";
import { useBotJobs } from "@/queries";
import { useUI } from "@/store/ui";
import { botJobLook, type BotJobData } from "./jobs";

/** A bot's worker, watched beside the bot's chat. */
export function BotWorkerPane({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const name = useUI((s) => s.sessions.find((x) => x.id === sessionId)?.name || "Worker");
  const { data: jobsData } = useBotJobs();
  const job = useMemo(
    () => ((jobsData as BotJobData[] | undefined) ?? []).find((j) => j.sessionId === sessionId),
    [jobsData, sessionId]
  );
  return (
    <SessionSidePane
      sessionId={sessionId}
      title={job?.title || name}
      status={job ? botJobLook(job) : null}
      projectId={job?.projectId}
      gone="This worker is gone."
      onClose={onClose}
    />
  );
}
