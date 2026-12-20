import { useEffect, useMemo, useRef } from "react";
import type { Automation } from "@/features/automations/types";
import { useTeamsData } from "@/features/teams/useTeams";
import { closeWorkspaceTab } from "@/lib/openWorkspaceTab";
import {
  automationHasTab,
  staleWorkspaceTabs,
  teamHasTab,
  withTabProjects,
  type WorkspaceTabKind,
} from "@/lib/workspaceTabs";
import { useAutomations } from "@/queries";
import { collectSessionIds, uiStore } from "@/store/ui";

/** Keeps each tab's project (for its scope and colour) in step with its list. Null items: not loaded yet. */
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

/** Closes the open tabs of one kind whose team or automation went away. Null items: not loaded yet. */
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
 * Deleting or archiving a team or automation, from anywhere (a row, its own
 * tab, an agent), closes its tab once the list says so. It also keeps which
 * project each tab belongs to.
 */
export function WorkspaceTabSync() {
  const { teams, loaded } = useTeamsData();
  const { data } = useAutomations();
  const automations = useMemo(
    () => (data === undefined ? null : ((data as Automation[] | null) ?? [])),
    [data]
  );
  useTabProjects("team", loaded ? teams : null, teamHasTab);
  useTabProjects("automation", automations, automationHasTab);
  useCloseStaleTabs("team", loaded ? teams : null, teamHasTab);
  useCloseStaleTabs("automation", automations, automationHasTab);
  return null;
}
