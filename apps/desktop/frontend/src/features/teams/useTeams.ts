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
  adapterId?: string;
  state?: string;
};

export type OpenGate = {
  id: string;
  checkpoint: string;
  summary: string;
  sessionId?: string;
};

export type TeamItem = {
  id: string;
  title: string;
  projectId?: string;
  leadSessionId?: string;
  status: string;
  approvalMode?: string;
  members: TeamMember[];
  openGate?: OpenGate | null;
};

type Snapshot = {
  teams: TeamItem[];
  roles: TeamRoleOpt[];
  clis: AgentCLIOption[];
};

let snap: Snapshot = { teams: [], roles: [], clis: [] };
let loaded = false;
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
