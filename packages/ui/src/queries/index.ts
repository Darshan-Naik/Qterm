import { callOn } from "@/lib/onMachine";
import { useEffect } from "react";
import { Call } from "@/engine/runtime";
import { invalidateQuery, useQuery } from "qortex-query-react";
import {
  ListProjects,
  ListSessions,
  ListAgentCLIs,
  MachineAgentInstalls,
  MachineAgents,
  ListArchivedBotJobs,
  ListSchedules,
  ListBots,
  ListBotJobs,
  GetGitStatus,
  GetGitSnapshot,
  ListGitBranches,
  ListGitStashes,
  ListGitWorktrees,
  GetConfig,
  ListIDEs,
  ProjectWorktrees,
} from "../../wailsjs/go/main/App";

import { registerAgentCLIs, type AgentCLI } from "@/lib/providers";
import { EventsOn } from "../../wailsjs/runtime/runtime";
import { invalidateGitViews } from "./git";
import { useQueryWhen } from "./useQueryWhen";

export * from "./git";

export type IDEInfo = { id: string; label: string };

const gitPaths = new Set<string>();
let focusBound = false;

function ensureGitFocusRefresh() {
  if (focusBound) return;
  focusBound = true;
  window.addEventListener("focus", () => {
    for (const path of gitPaths) invalidateQuery(["git", path]);
  });
}

export function useProjects() {
  return useQuery(["projects"], {
    fetcher: () => ListProjects(),
    staleTime: 5_000,
  });
}

export function useSessions() {
  return useQuery(["sessions"], {
    fetcher: () => ListSessions(),
    staleTime: 1_000,
  });
}

export function useGitStatus(path: string | undefined) {
  useEffect(() => {
    if (!path) return;
    gitPaths.add(path);
    ensureGitFocusRefresh();
    return () => {
      gitPaths.delete(path);
    };
  }, [path]);

  return useQueryWhen(["git", path || ""], {
    fetcher: () => GetGitStatus(path || ""),
    enabled: !!path,
    staleTime: 15_000,
    persist: false,
  });
}

export function useGitSnapshot(path: string | undefined, enabled: boolean) {
  const active = !!path && enabled;
  const res = useQueryWhen(["git-snapshot", path || ""], {
    fetcher: () => GetGitSnapshot(path || ""),
    enabled: active,
    staleTime: 2_000,
    persist: false,
  });
  return res;
}

export function useGitBranches(path: string | undefined, enabled: boolean) {
  const active = !!path && enabled;
  const res = useQueryWhen(["git-branches", path || ""], {
    fetcher: () => ListGitBranches(path || ""),
    enabled: active,
    staleTime: 5_000,
    persist: true,
    refetchOnSubscribe: "always",
  });
  return res;
}

export function useGitStashes(path: string | undefined, enabled: boolean) {
  const active = !!path && enabled;
  const res = useQueryWhen(["git-stashes", path || ""], {
    fetcher: () => ListGitStashes(path || ""),
    enabled: active,
    staleTime: 5_000,
    persist: false,
  });
  return res;
}

export function useGitWorktrees(path: string | undefined, enabled: boolean) {
  const active = !!path && enabled;
  useEffect(() => (active && path ? watchWorktrees(path) : undefined), [active, path]);
  const res = useQueryWhen(["git-worktrees", path || ""], {
    fetcher: () => ListGitWorktrees(path || ""),
    enabled: active,
    staleTime: 5_000,
    persist: false,
  });
  return res;
}

/** Every project's worktrees by project id, for pickers across projects. */
export function useProjectWorktrees(enabled: boolean) {
  return useQueryWhen(["project-worktrees"], {
    fetcher: () => ProjectWorktrees(),
    enabled,
    staleTime: 2_000,
    persist: true,
    refetchOnSubscribe: "always",
  });
}

export function invalidateGit(path: string) {
  if (!path) return;
  invalidateQuery(["git", path]);
  invalidateQuery(["git-snapshot", path]);
  invalidateQuery(["git-branches", path]);
  invalidateQuery(["git-stashes", path]);
  invalidateQuery(["git-worktrees", path]);
  invalidateGitViews(path);
}

export function useAppConfig() {
  return useQuery(["config"], {
    fetcher: () => GetConfig(),
    staleTime: 10_000,
  });
}

const MACHINE_AGENTS = "machine-agents";
const MACHINE_INSTALLS = "machine-agent-installs";
const MACHINE_ASKED = "machine-asked";
/** What `useOnMachine` is asked of a machine's agents. */
const MACHINE_AGENT_CALLS = ["DisabledProviders", "DefaultAdapterID", "ProviderUpdates"];

export function useAgentCLIs(enabled = true) {
  return useQueryWhen(["agent-clis"], {
    fetcher: async () => {
      const list = await ListAgentCLIs();
      registerAgentCLIs(list as AgentCLI[] | null);
      return list;
    },
    enabled,
    staleTime: 10_000,
    persist: true,
    refetchOnSubscribe: "always",
  });
}

export function useDisabledProviders(enabled = true) {
  return useQueryWhen(["disabled-providers"], {
    fetcher: async () => {
      try {
        return ((await Call.ByName("main.App.DisabledProviders")) as Record<string, boolean> | null) ?? {};
      } catch {
        return {} as Record<string, boolean>;
      }
    },
    enabled,
    staleTime: 10_000,
    persist: false,
  });
}

/** The agents on one of the user's machines. */
export function useMachineAgents(machineId: string) {
  return useQueryWhen([MACHINE_AGENTS, machineId], {
    fetcher: () => MachineAgents(machineId),
    enabled: !!machineId,
    staleTime: 10_000,
    refetchOnSubscribe: "always",
  });
}

/** Which of them are installed and signed in: some are asked, so it can take a moment. */
export function useMachineAgentInstalls(machineId: string) {
  return useQueryWhen([MACHINE_INSTALLS, machineId], {
    fetcher: () => MachineAgentInstalls(machineId),
    enabled: !!machineId,
    staleTime: 10_000,
    refetchOnSubscribe: "always",
  });
}

/** Something a machine's own app says of its agents, read again when they change there. */
export function useOnMachine<T>(machineId: string, method: string) {
  return useQueryWhen([MACHINE_ASKED, machineId, method], {
    fetcher: () => callOn<T>(machineId, method),
    enabled: !!machineId,
    staleTime: 10_000,
    refetchOnSubscribe: "always",
  });
}

export function invalidateMachineAgents(machineId: string) {
  for (const method of MACHINE_AGENT_CALLS) invalidateQuery([MACHINE_ASKED, machineId, method]);
  invalidateQuery([MACHINE_AGENTS, machineId]);
  invalidateQuery([MACHINE_INSTALLS, machineId]);
}

export function invalidateAgentCLIs() {
  invalidateQuery(["agent-clis"]);
  invalidateQuery(["disabled-providers"]);
}

export function useInstalledIDEs() {
  return useQuery(["ides"], {
    fetcher: () => ListIDEs() as Promise<IDEInfo[]>,
    staleTime: 60_000,
    persist: true,
  });
}

let botsLive = false;

/** Keeps bots, their jobs and schedules in step with the app, whoever shows them. */
function ensureBotsFocusRefresh() {
  if (botsLive) return;
  botsLive = true;
  window.addEventListener("focus", () => {
    invalidateBots();
    invalidateSchedules();
  });
  EventsOn("schedules:changed", invalidateSchedules);
  EventsOn("bots:changed", invalidateBots);
}

// Worktree lists on screen. A bot's scratch checkouts are left out of them, and
// which those are changes with its jobs and sessions.
const worktreePaths = new Map<string, number>();
let worktreesLive = false;

function invalidateWorktrees() {
  for (const path of worktreePaths.keys()) invalidateQuery(["git-worktrees", path]);
}

function watchWorktrees(path: string): () => void {
  if (!worktreesLive) {
    worktreesLive = true;
    EventsOn("bots:changed", invalidateWorktrees);
    EventsOn("sessions:changed", invalidateWorktrees);
  }
  worktreePaths.set(path, (worktreePaths.get(path) ?? 0) + 1);
  return () => {
    const left = (worktreePaths.get(path) ?? 1) - 1;
    if (left > 0) worktreePaths.set(path, left);
    else worktreePaths.delete(path);
  };
}

/** Standing bots list with focus refresh (fast-and-fresh). */
export function useBots() {
  useEffect(() => {
    ensureBotsFocusRefresh();
  }, []);
  return useQuery(["bots"], {
    fetcher: () => ListBots(),
    staleTime: 2_000,
    persist: false,
    refetchOnSubscribe: "always",
  });
}

export function useBotJobs() {
  useEffect(() => {
    ensureBotsFocusRefresh();
  }, []);
  return useQuery(["bot-jobs"], {
    fetcher: () => ListBotJobs(),
    staleTime: 1_000,
    persist: false,
    refetchOnSubscribe: "always",
  });
}

/** Ended jobs put away, every bot's, newest first. */
export function useArchivedBotJobs() {
  useEffect(() => {
    ensureBotsFocusRefresh();
  }, []);
  return useQuery(["bot-jobs-archived"], {
    fetcher: () => ListArchivedBotJobs(),
    staleTime: 2_000,
    persist: false,
    refetchOnSubscribe: "always",
  });
}

export function invalidateBots() {
  invalidateQuery(["bots"]);
  invalidateQuery(["bot-jobs"]);
  invalidateQuery(["bot-jobs-archived"]);
}

/** Schedules with focus + subscribe refresh. */
export function useSchedules() {
  useEffect(() => {
    ensureBotsFocusRefresh();
  }, []);
  return useQuery(["schedules"], {
    fetcher: () => ListSchedules(),
    staleTime: 3_000,
    persist: false,
    refetchOnSubscribe: "always",
  });
}

export function invalidateSchedules() {
  invalidateQuery(["schedules"]);
}
