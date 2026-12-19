import { useEffect } from "react";
import { invalidateQuery, setQueryData, useQuery } from "qortex-query-react";
import { useEnabledRefetch } from "@/queries/enabledRefetch";
import { CheckDevTools } from "../../../wailsjs/go/main/App";

export type DevToolProblem = {
  tool: "git" | "git-lfs" | "gh" | string;
  message: string;
  fix: { label: string; command?: string; url?: string };
};

// Tools get installed (and signed out of) outside the app.
const RECHECK_MS = 5 * 60_000;

export const devToolsKey = (path: string) => ["dev-tools", path] as const;

/** What the project at path is missing for git and pull requests. */
export function useDevTools(path: string, enabled = true) {
  const on = enabled && !!path;
  const query = useQuery(devToolsKey(path), {
    fetcher: async () => ((await CheckDevTools(path, false)) ?? []) as DevToolProblem[],
    enabled: on,
    staleTime: RECHECK_MS,
    persist: true,
    refetchOnSubscribe: "always",
  });
  useEnabledRefetch(on, query.refetch, path);
  useEffect(() => {
    if (!on) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) void query.refetch();
    }, RECHECK_MS);
    return () => window.clearInterval(timer);
  }, [on, query.refetch]);
  return query;
}

/** Checks the project again, skipping the main-process cache. */
export async function recheckDevTools(path: string) {
  try {
    const next = ((await CheckDevTools(path, true)) ?? []) as DevToolProblem[];
    setQueryData(devToolsKey(path), next);
  } catch {
    invalidateQuery(devToolsKey(path));
  }
}
