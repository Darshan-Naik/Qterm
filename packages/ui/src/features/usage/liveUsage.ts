import { useEffect } from "react";
import { setQueryData, useQuery } from "qortex-query-react";
import { AgentUsageSnapshot, SyncAgentUsage } from "../../../wailsjs/go/main/App";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import type { AgentUsageReport } from "./types";

type UsageSnapshot = {
  reports: AgentUsageReport[];
  /** Unix ms of the newest reading. */
  updatedAt?: number;
  syncing: boolean;
  syncingAdapterIds: string[];
};

type RefreshOptions = {
  /** One agent; every one in use without it. */
  adapterId?: string;
  /** False takes a recent answer as it is. */
  fresh?: boolean;
};

const KEY = ["usage-snapshot"] as const;
const EMPTY: UsageSnapshot = { reports: [], syncing: false, syncingAdapterIds: [] };

const toSnapshot = (raw: unknown): UsageSnapshot => ({ ...EMPTY, ...((raw as UsageSnapshot | null) ?? {}) });

let subscribed = false;

// Main keeps the reading current and sends it as it changes, so one listener
// serves the title bar, the inspector and the usage dialog.
function ensureSubscribed() {
  if (subscribed) return;
  subscribed = true;
  EventsOn("agent-usage:changed", (raw: unknown) => setQueryData<UsageSnapshot>(KEY, toSnapshot(raw)));
}

/** Every agent's token use and plan limits, as last read. */
export function useLiveUsage(): UsageSnapshot {
  useEffect(ensureSubscribed, []);
  const { data } = useQuery(KEY, {
    fetcher: async () => toSnapshot(await AgentUsageSnapshot()),
    staleTime: 30_000,
    persist: true,
    refetchOnSubscribe: "always",
    usePreviousDataOnError: true,
  });
  return (data as UsageSnapshot | undefined) ?? EMPTY;
}

/** Reads one agent's usage now, or everyone's. */
export async function refreshUsage({ adapterId = "", fresh = true }: RefreshOptions = {}): Promise<void> {
  setQueryData<UsageSnapshot>(KEY, toSnapshot(await SyncAgentUsage({ adapterId, fresh })));
}
