import { useEffect, useState } from "react";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { ListAgentCLIs, ListOrchestratorRoles, ListOrchestrators } from "../../../wailsjs/go/main/App";
import type { AgentCLIOption } from "./adapterLabels";
import type { OrchestratorRoleOpt } from "./OrchestratorEditorDialog";

export type OrchestratorMember = {
  orchestratorId: string;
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

export type OrchestratorMissingSkills = { sessionId: string; name: string; skills: string[] };

export type OpenGate = {
  id: string;
  checkpoint: string;
  summary: string;
  sessionId?: string;
};

export type OrchestratorItem = {
  id: string;
  title: string;
  brief?: string;
  plan?: string;
  summary?: string;
  projectId?: string;
  /** Where the team works, when not in the project's own folder. */
  cwd?: string;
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
  /** The bot that has the team to itself. */
  keptBy?: string;
  members: OrchestratorMember[];
  openGate?: OpenGate | null;
  missingSkills?: OrchestratorMissingSkills[] | null;
};

/** Done or cancelled: the orchestrator's work has stopped. */
export function orchestratorEnded(status: string): boolean {
  return status === "done" || status === "cancelled";
}

type Snapshot = {
  orchestrators: OrchestratorItem[];
  roles: OrchestratorRoleOpt[];
  clis: AgentCLIOption[];
  /** False until the first list arrives: an empty list before then says nothing. */
  loaded: boolean;
};

let snap: Snapshot = { orchestrators: [], roles: [], clis: [], loaded: false };
let loaded = false;

/** The latest orchestrators list, for callers outside React. */
export function orchestratorsSnapshot(): Snapshot {
  return snap;
}
let inflight: Promise<void> | null = null;
const listeners = new Set<() => void>();
let eventSubCount = 0;
let offOrchestratorsEvent: (() => void) | undefined;

function notify() {
  for (const fn of listeners) fn();
}

export async function refreshOrchestrators(): Promise<void> {
  if (inflight) return inflight;
  inflight = Promise.all([
    ListOrchestrators().catch(() => []),
    ListOrchestratorRoles().catch(() => []),
    ListAgentCLIs().catch(() => []),
  ])
    .then(([orchestrators, roles, clis]) => {
      snap = {
        orchestrators: (orchestrators as OrchestratorItem[]) || [],
        roles: (roles as OrchestratorRoleOpt[]) || [],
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

/** Shared subscription to orchestrators, team roles, and installed CLIs across all project rows. */
export function useOrchestratorsData(): Snapshot {
  const [state, setState] = useState<Snapshot>(snap);

  useEffect(() => {
    const onChange = () => setState(snap);
    listeners.add(onChange);
    eventSubCount += 1;
    if (eventSubCount === 1) {
      offOrchestratorsEvent = EventsOn("orchestrators:changed", () => {
        void refreshOrchestrators();
      });
    }
    if (!loaded) {
      void refreshOrchestrators();
    } else {
      setState(snap);
    }
    return () => {
      listeners.delete(onChange);
      eventSubCount -= 1;
      if (eventSubCount <= 0) {
        eventSubCount = 0;
        offOrchestratorsEvent?.();
        offOrchestratorsEvent = undefined;
      }
    };
  }, []);

  return state;
}

/** Collect all session IDs owned by the given orchestrators (lead + members). */
export function collectOrchestratorSessionIds(orchestrators: OrchestratorItem[]): Set<string> {
  const ids = new Set<string>();
  for (const t of orchestrators) {
    if (t.leadSessionId) ids.add(t.leadSessionId);
    for (const m of t.members || []) {
      if (m.sessionId) ids.add(m.sessionId);
    }
  }
  return ids;
}
