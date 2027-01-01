import type { SessionInfo, SessionState } from "../../store/types.ts";

// What a bot keeps to itself in a project: a session, or a team by its lead. A
// job stays in the bot's own folder; this runs in the project. Pure, so the
// sidebar, the jobs strip and the bot's face can't disagree about one.

export type BotRun = {
  sessionId: string;
  name: string;
  projectId: string;
  /** The checkout it is in, when that isn't the project's own. */
  worktree?: string;
  /** ms epoch. */
  startedAt: number;
  team?: { id: string; status: string; waiting: boolean };
};

export type BotRunLook = { label: string; color?: string; live: boolean; needsYou?: boolean };

type Team = { id: string; title: string; status: string; leadSessionId?: string; openGate?: unknown };

/** A bot's runs, newest first. */
export function botRunsOf(sessions: readonly SessionInfo[], teams: readonly Team[], botId: string): BotRun[] {
  return sessions
    .filter((s) => s.botRun?.botId === botId && s.botRun.readOnly)
    .map((s) => {
      const team = teams.find((t) => t.leadSessionId === s.id);
      return {
        sessionId: s.id,
        name: team?.title || s.name,
        projectId: s.projectId,
        worktree: s.worktree,
        startedAt: Date.parse(s.createdAt ?? "") || 0,
        team: team && {
          id: team.id,
          status: team.status,
          waiting: team.status === "awaiting-approval" || !!team.openGate,
        },
      };
    })
    .sort((a, b) => b.startedAt - a.startedAt);
}

const NEEDS_YOU: BotRunLook = { label: "Needs you", color: "var(--color-status-waiting)", live: true, needsYou: true };
const WORKING: BotRunLook = { label: "Working", color: "var(--color-status-running)", live: true };

/** How one stands: a team by its own status, unless its lead is stopped on the user. */
export function botRunLook(
  { team }: Pick<BotRun, "team">,
  state: Pick<SessionState, "blocked" | "working" | "status"> | undefined
): BotRunLook {
  if (state?.blocked || state?.status === "action_required" || team?.waiting) return NEEDS_YOU;
  if (state?.working || team?.status === "active") return WORKING;
  if (!team) return { label: "Idle", live: false };
  return { label: team.status === "paused" ? "Paused" : "Ended", live: false };
}
