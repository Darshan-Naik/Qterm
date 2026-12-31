import { useCallback, useEffect, useMemo, useRef } from "react";
import { botOfSchedule } from "@/features/bots/schedules";
import type { Schedule } from "@/features/schedules/types";
import { useOrchestratorsData } from "@/features/orchestrators/useOrchestrators";
import { closeWorkspaceTab } from "@/lib/openWorkspaceTab";
import {
  scheduleHasTab,
  staleWorkspaceTabs,
  orchestratorHasTab,
  withTabProjects,
  type WorkspaceTabKind,
} from "@/lib/workspaceTabs";
import { useBots, useSchedules } from "@/queries";
import { collectSessionIds, uiStore } from "@/store/ui";

/**
 * Keeps each tab's project (for its scope and colour) in step with its list. One
 * without is a bot's, and leaves the active project alone. Null items: not
 * loaded yet.
 */
function useTabProjects<T extends { id: string; projectId?: string }>(
  kind: WorkspaceTabKind,
  items: readonly T[] | null,
  hasTab: (item: T) => boolean
) {
  useEffect(() => {
    if (!items) return;
    const prev = uiStore.get().workspaceTabProjects;
    const next = withTabProjects(prev, kind, items, hasTab);
    if (next !== prev) uiStore.set({ workspaceTabProjects: next });
  }, [kind, items, hasTab]);
}

const teamInProject = (t: Parameters<typeof orchestratorHasTab>[0] & { keptBy?: string }) => orchestratorHasTab(t) && !t.keptBy;

/** Closes the open tabs of one kind whose orchestrator or schedule went away. Null items: not loaded yet. */
function useCloseStaleTabs<T extends { id: string }>(
  kind: WorkspaceTabKind,
  items: readonly T[] | null,
  hasTab: (item: T) => boolean
) {
  const listedBefore = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!items) return;
    const listed = new Set(items.map((i) => i.id));
    const live = new Set(items.filter(hasTab).map((i) => i.id));
    const open = collectSessionIds(uiStore.get().splitTree);
    const stale = staleWorkspaceTabs(open, kind, listed, live, listedBefore.current);
    listedBefore.current = listed;
    for (const tabId of stale) void closeWorkspaceTab(tabId);
  }, [kind, items, hasTab]);
}

/**
 * Deleting or archiving an orchestrator or schedule, from anywhere (a row, its own
 * tab, an agent), closes its tab once the list says so. It also keeps which
 * project each tab belongs to.
 */
export function WorkspaceTabSync() {
  const { orchestrators, loaded } = useOrchestratorsData();
  const { data } = useSchedules();
  const schedules = useMemo(
    () => (data === undefined ? null : ((data as Schedule[] | null) ?? [])),
    [data]
  );
  const { data: bots } = useBots();
  const inProject = useCallback(
    (s: Schedule) => scheduleHasTab(s) && !botOfSchedule((bots as { sessionId?: string }[] | undefined) ?? [], s),
    [bots]
  );
  useTabProjects("orchestrator", loaded ? orchestrators : null, teamInProject);
  useTabProjects("schedule", schedules, inProject);
  useCloseStaleTabs("orchestrator", loaded ? orchestrators : null, orchestratorHasTab);
  useCloseStaleTabs("schedule", schedules, scheduleHasTab);
  return null;
}
