import { useCallback, useEffect, useState } from "react";
import { invalidateQuery, setQueryData } from "qortex-query-react";
import { MCP_SIGN_IN, type McpSignInResult } from "@/features/session-inspector/mcpSignIn";
import { useQueryWhen } from "@/queries/useQueryWhen";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { McpStatus } from "./api";
import type { McpStatusResult } from "./types";

const keyOf = (projectId: string, adapterId: string) => ["mcp-status", projectId, adapterId];

/**
 * How an agent's tool servers are doing in a project, as its CLI says. Asking
 * takes the CLI seconds, so the last answer stands until there is a new one;
 * main keeps one for a few minutes, and `recheck` asks past it.
 */
export function useMcpStatus(projectId: string, adapterId: string) {
  const enabled = adapterId !== "" && adapterId !== "plain";
  const { data, isFetching, isError } = useQueryWhen(keyOf(projectId, adapterId), {
    fetcher: () => McpStatus(projectId, adapterId, false),
    enabled,
    staleTime: 60_000,
    refetchOnSubscribe: "stale",
    usePreviousDataOnError: true,
  });
  const [checking, setChecking] = useState(false);

  const recheck = useCallback(async () => {
    if (!enabled) return;
    setChecking(true);
    try {
      setQueryData(keyOf(projectId, adapterId), await McpStatus(projectId, adapterId, true));
    } catch {
      // What was last known stands. What the CLI itself says is wrong is in its answer.
    } finally {
      setChecking(false);
    }
  }, [enabled, projectId, adapterId]);

  // Signed in to one: main has asked the agent about them all again.
  useEffect(() => {
    if (!enabled) return;
    const off = EventsOn(MCP_SIGN_IN, (r: McpSignInResult) => {
      if (r?.ok && r.projectId === projectId && r.adapterId === adapterId) invalidateQuery(keyOf(projectId, adapterId));
    });
    return () => off?.();
  }, [enabled, projectId, adapterId]);

  return {
    status: (data as McpStatusResult | undefined) ?? null,
    loading: checking || !!isFetching,
    failed: !!isError,
    recheck,
  };
}
