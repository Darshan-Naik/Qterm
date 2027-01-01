import { randomTerminalName } from "@/lib/terminalNames";
import type { BotRun, DelegatedTask, LimitResume, SessionInfo } from "@/store/types";
import { SetSessionName } from "../../wailsjs/go/main/App";

/** Shell OSC titles: user@host or user@host:path — not Qterm session labels. */
export function looksLikeShellTitle(name: string) {
  return /^[^\s@]+@[^\s@]+/.test(name);
}

type SessionInput = {
  id: string;
  name: string;
  projectId?: string;
  cwd: string;
  worktree?: string;
  pinned?: boolean;
  createdAt?: string;
  agentCli?: string;
  kind?: string;
  view?: string;
  adapterId?: string;
  accountId?: string;
  parentSessionId?: string;
  createdBy?: string;
  botId?: string;
  botRun?: BotRun | null;
  keptBy?: string;
  sortOrder?: number;
  extensionId?: string;
  background?: boolean;
  delegated?: Omit<DelegatedTask, "status"> & { status: string } | null;
  limitResume?: LimitResume | null;
};

/** Map backend sessions (already start-time sorted). Fix shell OSC titles only. */
export function mapLiveSessions(live: SessionInput[], prev: SessionInfo[] = []): SessionInfo[] {
  const prevById = new Map(prev.map((s) => [s.id, s]));
  const usedNames = prev.map((s) => s.name);

  return live.map((s) => {
    const prior = prevById.get(s.id);
    let name = s.name;
    if (looksLikeShellTitle(name)) {
      name = prior && !looksLikeShellTitle(prior.name) ? prior.name : randomTerminalName(usedNames);
      if (name !== s.name) void SetSessionName(s.id, name);
    }
    usedNames.push(name);
    const view = s.view === "chat" ? "chat" : "cli";
    return {
      id: s.id,
      name,
      projectId: s.projectId || "",
      cwd: s.cwd,
      worktree: s.worktree || undefined,
      pinned: s.pinned,
      createdAt: s.createdAt || prior?.createdAt,
      kind: s.kind || prior?.kind,
      view,
      adapterId: s.adapterId || prior?.adapterId,
      accountId: s.accountId || undefined,
      parentSessionId: s.parentSessionId || prior?.parentSessionId,
      createdBy: s.createdBy || prior?.createdBy,
      botId: s.botId || prior?.botId,
      botRun: s.botRun || undefined,
      keptBy: s.keptBy || undefined,
      agentCli: s.agentCli || prior?.agentCli,
      sortOrder: s.sortOrder || undefined,
      extensionId: s.extensionId || undefined,
      background: s.background || undefined,
      delegated: (s.delegated as DelegatedTask | null) || undefined,
      limitResume: s.limitResume || undefined,
    };
  });
}

/** sessionId → agent CLI while that conversation is still live in the terminal. */
export function agentsFromLiveSessions(
  live: Array<{ id?: string; agentCli?: string; adapterId?: string }>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const s of live) {
    const agent = s.adapterId || s.agentCli;
    if (s.id && agent) out[s.id] = agent;
  }
  return out;
}

/** Seed from config.json — sort by createdAt when present. */
export function sortSessionsByStart(sessions: SessionInfo[]): SessionInfo[] {
  return [...sessions].sort((a, b) => {
    const pa = a.pinned ? 1 : 0;
    const pb = b.pinned ? 1 : 0;
    if (pa !== pb) return pb - pa;
    const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
    const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
    return ta - tb;
  });
}

export function sortProjectsByAdded<T extends { addedAt?: string }>(projects: T[]): T[] {
  return [...projects].sort((a, b) => {
    const ta = a.addedAt ? Date.parse(a.addedAt) : 0;
    const tb = b.addedAt ? Date.parse(b.addedAt) : 0;
    return ta - tb;
  });
}
