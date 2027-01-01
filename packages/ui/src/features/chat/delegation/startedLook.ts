import { formatTime } from "../../../lib/formatTime.ts";
import type { SessionInfo, SessionState } from "../../../store/types.ts";

export type StartedLook = { label: string; color?: string; live: boolean };

const RUNNING = "var(--color-status-running)";
const WAITING = "var(--color-status-waiting)";

const OUTCOME: Record<"done" | "failed" | "stopped", StartedLook> = {
  done: { label: "Done", color: "var(--color-status-success)", live: false },
  failed: { label: "Failed", color: "var(--color-status-error)", live: false },
  stopped: { label: "Stopped", live: false },
};

/**
 * How a session another one started is getting on, in a word. A question to the
 * user wins: nothing moves until it is answered.
 */
export function startedLook(
  session: Pick<SessionInfo, "delegated" | "limitResume">,
  state: Pick<SessionState, "blocked" | "working"> | undefined
): StartedLook {
  if (state?.blocked) return { label: "Needs you", color: WAITING, live: true };
  if (session.limitResume) return { label: `Resumes ${formatTime(session.limitResume.at)}`, color: WAITING, live: false };
  const status = session.delegated?.status;
  if (status && status !== "working") return OUTCOME[status];
  if (status || state?.working) return { label: "Working", color: RUNNING, live: true };
  return { label: "Idle", live: false };
}
