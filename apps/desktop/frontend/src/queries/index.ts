import { useEffect } from "react";
import { Call } from "@wailsio/runtime";
import { invalidateQuery, setQueryData, useQuery } from "qortex-query-react";
import {
  ListProjects,
  ListSessions,
  ListAgentCLIs,
  ListAgentUsage,
  ListAutomations,
  ListBots,
  ListBotJobs,
  GetGitStatus,
  GetGitSnapshot,
  ListGitBranches,
  ListGitStashes,
  ListGitWorktrees,
  GetConfig,
  ListIDEs,
} from "../../wailsjs/go/main/App";

import { invalidateGitViews } from "./git";
import { useEnabledRefetch } from "./enabledRefetch";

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

  return useQuery(["git", path || ""], {
    fetcher: () => GetGitStatus(path || ""),
    enabled: !!path,
    staleTime: 15_000,
    persist: false,
  });
}

export function useGitSnapshot(path: string | undefined, enabled: boolean) {
  const active = !!path && enabled;
  const res = useQuery(["git-snapshot", path || ""], {
    fetcher: () => GetGitSnapshot(path || ""),
    enabled: active,
    staleTime: 2_000,
    persist: false,
  });
  useEnabledRefetch(active, res.refetch, path || "");
  return res;
}

export function useGitBranches(path: string | undefined, enabled: boolean) {
  const active = !!path && enabled;
  const res = useQuery(["git-branches", path || ""], {
    fetcher: () => ListGitBranches(path || ""),
    enabled: active,
    staleTime: 5_000,
    persist: true,
    refetchOnSubscribe: "always",
  });
  useEnabledRefetch(active, res.refetch, path || "");
  return res;
}

export function useGitStashes(path: string | undefined, enabled: boolean) {
  const active = !!path && enabled;
  const res = useQuery(["git-stashes", path || ""], {
    fetcher: () => ListGitStashes(path || ""),
    enabled: active,
    staleTime: 5_000,
    persist: false,
  });
  useEnabledRefetch(active, res.refetch, path || "");
  return res;
}

export function useGitWorktrees(path: string | undefined, enabled: boolean) {
  const active = !!path && enabled;
  const res = useQuery(["git-worktrees", path || ""], {
    fetcher: () => ListGitWorktrees(path || ""),
    enabled: active,
    staleTime: 5_000,
    persist: false,
  });
  useEnabledRefetch(active, res.refetch, path || "");
  return res;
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

export function useAgentCLIs(enabled = true) {
  return useQuery(["agent-clis"], {
    fetcher: () => ListAgentCLIs(),
    enabled,
    staleTime: 10_000,
    persist: true,
    refetchOnSubscribe: "always",
  });
}

export function useAgentUsage(enabled = true) {
  const res = useQuery(["agent-usage"], {
    fetcher: () => ListAgentUsage(),
    enabled,
    staleTime: 30_000,
    persist: true,
    refetchOnSubscribe: "always",
    usePreviousDataOnError: true,
  });
  useEnabledRefetch(enabled, res.refetch, "agent-usage");
  return res;
}

export async function refreshAgentUsage() {
  const raw = await Call.ByName("main.App.RefreshAgentUsage");
  const list = Array.isArray(raw) ? raw : [];
  setQueryData(["agent-usage"], list);
  return list;
}

export function useDisabledProviders(enabled = true) {
  return useQuery(["disabled-providers"], {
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

let botsFocusBound = false;

function ensureBotsFocusRefresh() {
  if (botsFocusBound) return;
  botsFocusBound = true;
  window.addEventListener("focus", () => {
    invalidateQuery(["bots"]);
    invalidateQuery(["bot-jobs"]);
    invalidateQuery(["automations"]);
  });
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

export function invalidateBots() {
  invalidateQuery(["bots"]);
  invalidateQuery(["bot-jobs"]);
}

/** Automations with focus + subscribe refresh. */
export function useAutomations() {
  useEffect(() => {
    ensureBotsFocusRefresh();
  }, []);
  return useQuery(["automations"], {
    fetcher: () => ListAutomations(),
    staleTime: 3_000,
    persist: false,
    refetchOnSubscribe: "always",
  });
}

export function invalidateAutomations() {
  invalidateQuery(["automations"]);
}
