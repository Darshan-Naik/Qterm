import type { SessionInfo, SessionState } from "../store/types.ts";

// Which sessions want the user, anywhere in the app, and which comes after the
// one on screen. By the same rules as the status list and the bots: what a bot
// has to itself is the bot's news, and an ended team asks for nothing. Pure.

/** `needs-you`: stopped on the user, or failed. `unread`: finished, not looked at yet. */
export type NeedTier = "needs-you" | "unread";

export type Need = {
  sessionId: string;
  tier: NeedTier;
  at: number;
  /** The team it is a member of: it opens there. */
  orchestratorId?: string;
};

type Orchestrator = {
  id: string;
  status: string;
  archivedAt?: number;
  leadSessionId?: string;
  openGate?: unknown;
  members: readonly { sessionId: string; state?: string }[];
};

export type NeedsInput = {
  sessions: readonly Pick<SessionInfo, "id" | "botId" | "keptBy" | "createdAt" | "background">[];
  states: Readonly<Record<string, SessionState | undefined>>;
  activityAt: Readonly<Record<string, number | undefined>>;
  orchestrators: readonly Orchestrator[];
  bots: readonly { id: string; sessionId?: string; unread?: number }[];
};

const RANK: Record<NeedTier, number> = { "needs-you": 0, unread: 1 };
const inOrder = (a: Need, b: Need) =>
  RANK[a.tier] - RANK[b.tier] || a.at - b.at || a.sessionId.localeCompare(b.sessionId);

const isOver = (o: Orchestrator) =>
  !!o.archivedAt || o.status === "done" || o.status === "cancelled" || o.status === "failed" || o.status === "archived";

/** Every session that wants the user: those waiting first, then unread ones, longest waiting first in each. */
export function sessionsThatNeedYou(input: NeedsInput): Need[] {
  const teams = new Map<string, { team: Orchestrator; lead: boolean; gone: boolean }>();
  for (const team of input.orchestrators) {
    for (const m of team.members) {
      teams.set(m.sessionId, { team, lead: m.sessionId === team.leadSessionId, gone: m.state === "dismissed" });
    }
    if (team.leadSessionId) teams.set(team.leadSessionId, { team, lead: true, gone: false });
  }
  const bots = new Map(input.bots.flatMap((bot) => (bot.sessionId ? [[bot.sessionId, bot] as const] : [])));

  const needs: Need[] = [];
  for (const { id, createdAt, background, keptBy } of input.sessions) {
    const state = input.states[id];
    const member = teams.get(id);
    if (member && (member.gone || isOver(member.team))) continue;

    const waiting = !!state?.blocked || state?.status === "action_required";
    let tier: NeedTier | null = null;
    const gate = member?.lead && (!!member.team.openGate || member.team.status === "awaiting-approval");
    if (keptBy || background) {
      if (waiting || gate) tier = "needs-you";
    } else {
      if (waiting || state?.failed || gate) tier = "needs-you";
      else if (!state?.working && (state?.unread || (bots.get(id)?.unread ?? 0) > 0)) tier = "unread";
    }
    if (!tier) continue;
    needs.push({
      sessionId: id,
      tier,
      at: input.activityAt[id] || Date.parse(createdAt ?? "") || 0,
      ...(member && !member.lead ? { orchestratorId: member.team.id } : {}),
    });
  }
  return needs.sort(inOrder);
}

/**
 * The one after the session in front, round and round. Looking at an unread one
 * takes it off the list, so `last` keeps the place it had.
 */
export function nextNeed(needs: readonly Need[], current: string | null, last: Need | null): Need | null {
  if (needs.length === 0) return null;
  const at = needs.findIndex((n) => n.sessionId === current);
  if (at !== -1) return needs[(at + 1) % needs.length];
  const after = last && last.sessionId === current ? needs.find((n) => inOrder(n, last) > 0) : undefined;
  return after ?? needs[0];
}
