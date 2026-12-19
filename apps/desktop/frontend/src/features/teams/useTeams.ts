import { useEffect, useState } from "react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { ListAgentCLIs, ListTeamRoles, ListTeams } from "../../../wailsjs/go/main/App";
import type { AgentCLIOption } from "./adapterLabels";
import type { TeamRoleOpt } from "./TeamEditorDialog";

export type TeamMember = {
  teamId: string;
  sessionId: string;
  role: string;
  roleId?: string;
  name?: string;
  charter?: string;
  reportsTo?: string;
  writes?: boolean;
  adapterId?: string;
  state?: string;
  skillsRequired?: string[];
  skillsSeen?: string[];
  hiredAt?: number;
  dismissedAt?: number;
};

export type TeamMissingSkills = { sessionId: string; name: string; skills: string[] };

export type OpenGate = {
  id: string;
  checkpoint: string;
  summary: string;
  sessionId?: string;
};

export type TeamItem = {
  id: string;
  title: string;
  brief?: string;
  plan?: string;
  summary?: string;
  projectId?: string;
  leadSessionId?: string;
  status: string;
  approvalMode?: string;
  roleIds?: string[];
  adapterId?: string;
  model?: string;
  effort?: string;
  createdAt?: number;
  endedAt?: number;
  endedReason?: string;
  archivedAt?: number;
  members: TeamMember[];
  openGate?: OpenGate | null;
  missingSkills?: TeamMissingSkills[] | null;
};

/** Done or cancelled: the team's work has stopped. */
export function teamEnded(status: string): boolean {
  return status === "done" || status === "cancelled";
}

type Snapshot = {
  teams: TeamItem[];
  roles: TeamRoleOpt[];
  clis: AgentCLIOption[];
  /** False until the first list arrives: an empty list before then says nothing. */
  loaded: boolean;
};

let snap: Snapshot = { teams: [], roles: [], clis: [], loaded: false };
let loaded = false;

/** The latest teams list, for callers outside React. */
export function teamsSnapshot(): Snapshot {
  return snap;
}
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();
let eventSubCount = 0;
let offTeamsEvent: (() => void) | undefined;

function notify() {
  for (const fn of listeners) fn();
}

export async function refreshTeams(): Promise<void> {
  if (inflight) return inflight;
  inflight = Promise.all([
    ListTeams().catch(() => []),
    ListTeamRoles().catch(() => []),
    ListAgentCLIs().catch(() => []),
  ])
    .then(([teams, roles, clis]) => {
      snap = {
        teams: (teams as TeamItem[]) || [],
        roles: (roles as TeamRoleOpt[]) || [],
        clis: (clis as AgentCLIOption[]) || [],
        loaded: true,
      };
      loaded = true;
      notify();
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Shared subscription to teams, team roles, and installed CLIs across all project rows. */
export function useTeamsData(): Snapshot {
  const [state, setState] = useState<Snapshot>(snap);

  useEffect(() => {
    const onChange = () => setState(snap);
    listeners.add(onChange);
    eventSubCount += 1;
    if (eventSubCount === 1) {
      offTeamsEvent = EventsOn("teams:changed", () => {
        void refreshTeams();
      });
    }
    if (!loaded) {
      void refreshTeams();
    } else {
      setState(snap);
    }
    return () => {
      listeners.delete(onChange);
      eventSubCount -= 1;
      if (eventSubCount <= 0) {
        eventSubCount = 0;
        offTeamsEvent?.();
        offTeamsEvent = undefined;
      }
    };
  }, []);

  return state;
}

/** Collect all session IDs owned by the given teams (lead + members). */
export function collectTeamSessionIds(teams: TeamItem[]): Set<string> {
  const ids = new Set<string>();
  for (const t of teams) {
    if (t.leadSessionId) ids.add(t.leadSessionId);
    for (const m of t.members || []) {
      if (m.sessionId) ids.add(m.sessionId);
    }
  }
  return ids;
}
