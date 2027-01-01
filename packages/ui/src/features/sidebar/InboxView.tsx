import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { MessageSquareText } from "lucide-react";
import { useUI, type SessionInfo } from "@/store/ui";
import { isUnbound } from "@/lib/sessions";
import { machineOfPath } from "@/lib/machineNames";
import { useHiddenMachines } from "@/lib/machines";
import { isPanelTerminal } from "@/lib/terminalDrawerState";
import { inBotSpace } from "@/lib/botSpace";
import { projectAccent } from "@/lib/projectColors";
import { isSessionWorktree } from "@/features/git";
import { ScheduleRow, useSidebarSchedules, type Schedule } from "@/features/schedules";
import {
  OrchestratorRow,
  collectOrchestratorSessionIds,
  useOrchestratorsData,
  type OrchestratorItem,
} from "@/features/orchestrators";
import { vtKey } from "@/lib/viewTransition";
import { ExtensionRunsRow } from "./ExtensionRunsRow";
import { flattenSessionTree } from "./flattenSessionTree";
import { toggleFolded, useFoldedSet } from "./foldState";
import { glideSidebar } from "./glideSidebar";
import type { SessionNode } from "./groupProjectSessions";
import {
  buildInboxEntries,
  entryActivity,
  entryBucket,
  entryHolds,
  type InboxEntry,
} from "./inboxEntries";
import {
  INBOX_RULES,
  INBOX_SECTIONS,
  arrange,
  arrangementSignature,
  place,
  positionIn,
  sectionOf,
  type ArrangedSection,
  type InboxGroupBy,
  type Placed,
  type PlacementTarget,
} from "./inboxPlacement";
import { useOpenTabs } from "./openTabs";
import { InboxSectionHeader } from "./InboxSectionHeader";
import { SessionProjectLine, type ProjectLineInfo } from "./SessionProjectLine";
import { SessionRow } from "./SessionRow";
import {
  useReportSidebarHit,
  useSidebarContentMatches,
  useSidebarNow,
  useSidebarQuery,
} from "./SidebarFilter";
import { matchedOnlyInConversation, sessionMatchesQuery, textMatchesQuery } from "./sidebarQuery";

/** While a menu holds the list, look again this often: closing one fires nothing we hear. */
const MENU_RECHECK_MS = 300;

type Entry = InboxEntry<OrchestratorItem, Schedule>;

const onToggleFold = (id: string) => glideSidebar(() => toggleFolded(id));

function basename(path: string): string {
  const n = (path || "").replace(/\/+$/, "");
  return n.slice(n.lastIndexOf("/") + 1) || n;
}

/** Nothing moves while the user is on the list: a menu open or a row being renamed. */
function listIsBusy(list: HTMLElement | null): boolean {
  if (document.querySelector('[role="menu"]')) return true;
  const active = document.activeElement;
  return !!list && !!active && active.tagName === "INPUT" && list.contains(active);
}

/**
 * The sidebar as one list across projects, by what each entry needs from the
 * user (status) or by when it was last active (recent). Placement is calm (see
 * inboxPlacement); rows themselves stay live. With `projectId` it lists only
 * that project and names none.
 */
export function InboxView({ groupBy, projectId }: { groupBy: InboxGroupBy; projectId?: string }) {
  const sessions = useUI((s) => s.sessions);
  const projects = useUI((s) => s.projects);
  const anims = useUI((s) => s.paneAnimations);
  const activityAt = useUI((s) => s.sessionActivityAt);
  const focusedSessionId = useUI((s) => s.focusedSessionId);
  const { orchestrators, roles, clis } = useOrchestratorsData();
  const query = useSidebarQuery();
  const contentIds = useSidebarContentMatches().ids;
  const now = useSidebarNow();
  const folded = useFoldedSet();
  const hidden = useHiddenMachines();
  const listRef = useRef<HTMLDivElement>(null);
  const openIds = useOpenTabs();

  const inScope = useCallback(
    (pid: string) => {
      if (projectId === undefined) return true;
      return isUnbound(projectId) ? isUnbound(pid) : pid === projectId;
    },
    [projectId]
  );

  // The same sessions the project tree lists: no team members, panel
  // terminals or what is in a bot's space.
  const scopedOrchestrators = useMemo(
    () => orchestrators.filter((t) => !t.keptBy && inScope(t.projectId || "")),
    [orchestrators, inScope]
  );
  const listed = useMemo(() => {
    const orchestratorIds = collectOrchestratorSessionIds(orchestrators);
    return sessions.filter(
      (s) =>
        !isPanelTerminal(s) &&
        !orchestratorIds.has(s.id) &&
        !inBotSpace(s) &&
        inScope(s.projectId) &&
        !hidden.has(machineOfPath(s.cwd))
    );
  }, [sessions, orchestrators, inScope, hidden]);
  const startedAt = useMemo(
    () => new Map(listed.map((s) => [s.id, s.createdAt ? Date.parse(s.createdAt) || 0 : 0])),
    [listed]
  );

  const schedules = useSidebarSchedules();
  // As the project tree lists them: in a known project, or Home.
  const scopedSchedules = useMemo(
    () =>
      schedules.filter(
        ({ projectId: pid }) => inScope(pid) && (isUnbound(pid) || projects.some((p) => p.id === pid))
      ),
    [schedules, inScope, projects]
  );
  const entries = useMemo(
    () => buildInboxEntries(listed, scopedOrchestrators, scopedSchedules),
    [listed, scopedOrchestrators, scopedSchedules]
  );
  const entryByKey = useMemo(() => new Map(entries.map((e) => [e.key, e] as const)), [entries]);

  const projectById = useMemo(() => new Map(projects.map((p) => [p.id, p] as const)), [projects]);
  const lineFor = useCallback(
    (pid: string, cwd?: string): ProjectLineInfo | undefined => {
      if (projectId !== undefined) return undefined;
      const project = projectById.get(pid);
      if (!project || isUnbound(pid)) return { label: "Home" };
      const worktree = cwd && isSessionWorktree(cwd, project.path) ? basename(cwd) : "";
      return {
        label: worktree ? `${project.name} · ${worktree}` : project.name,
        color: projectAccent(project.color),
      };
    },
    [projectById, projectId]
  );

  // Where each entry's live state files it, before any calming.
  const targets = useMemo(
    (): PlacementTarget[] =>
      entries.map((entry) => {
        const at = entryActivity(entry, activityAt, startedAt);
        const bucket = entryBucket(entry, anims);
        return { key: entry.key, at, section: sectionOf(groupBy, { bucket, at, pinned: entry.pinned }, now) };
      }),
    [entries, activityAt, startedAt, anims, groupBy, now]
  );

  // ── Calm placement ──────────────────────────────────────────────────────
  const sectionIds = useMemo(() => INBOX_SECTIONS[groupBy].map((s) => s.id), [groupBy]);
  const [hovered, setHovered] = useState(false);
  const [tick, setTick] = useState(0);
  const placedRef = useRef<Map<string, Placed>>(new Map());
  const groupedByRef = useRef(groupBy);
  const [arranged, setArranged] = useState<ArrangedSection[]>(() => {
    const { placed } = place(new Map(), targets, Date.now(), false, INBOX_RULES[groupBy]);
    placedRef.current = placed;
    return arrange(placed, sectionIds);
  });
  const shownRef = useRef(arrangementSignature(arranged));
  const focusedRef = useRef(focusedSessionId);
  focusedRef.current = focusedSessionId;
  const entriesRef = useRef(entries);
  entriesRef.current = entries;

  useEffect(() => {
    const at = Date.now();
    const busy = listIsBusy(listRef.current);
    const held = hovered || busy;
    // A new grouping files everything afresh, at once.
    const regrouped = groupedByRef.current !== groupBy;
    groupedByRef.current = groupBy;
    const { placed, wakeAt } = place(
      regrouped ? new Map() : placedRef.current,
      targets,
      at,
      held,
      INBOX_RULES[groupBy]
    );
    placedRef.current = placed;
    const next = arrange(placed, sectionIds);
    const signature = arrangementSignature(next);
    if (signature !== shownRef.current) {
      const before = shownRef.current;
      shownRef.current = signature;
      // What moves glides to its new place instead of jumping there.
      glideSidebar(() => setArranged(next));
      // The session you are in moved: keep its row in view.
      const focused = focusedRef.current;
      const holder = entriesRef.current.find((e) => entryHolds(e, focused));
      if (focused && holder && positionIn(before, holder.key) !== positionIn(signature, holder.key)) {
        requestAnimationFrame(() => {
          listRef.current
            ?.querySelector(`[data-session-row="${CSS.escape(focused)}"]`)
            ?.scrollIntoView({ block: "nearest" });
        });
      }
    }

    const timers: number[] = [];
    if (wakeAt !== null) {
      timers.push(window.setTimeout(() => setTick((n) => n + 1), Math.max(0, wakeAt - at) + 16));
    }
    if (busy && !hovered) timers.push(window.setTimeout(() => setTick((n) => n + 1), MENU_RECHECK_MS));
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [targets, groupBy, sectionIds, hovered, tick]);

  // Only the entry holding the focused session matters to folded sections.
  const focusedKey = useMemo(
    () => entries.find((e) => entryHolds(e, focusedSessionId))?.key ?? "",
    [entries, focusedSessionId]
  );

  const renderEntry = useCallback(
    (entry: Entry): ReactNode[] => {
      if (entry.kind === "orchestrator") {
        const project = projectById.get(entry.projectId);
        const line = lineFor(entry.projectId);
        return [
          <div key={entry.key} className="min-w-0">
            {line ? (
              <div {...vtKey(`line-${entry.key}`)}>
                <SessionProjectLine line={line} className="px-3 pt-0.5" />
              </div>
            ) : null}
            <OrchestratorRow
              orchestrator={entry.orchestrator}
              accent={project ? projectAccent(project.color) : undefined}
              roles={roles}
              clis={clis}
              defaultExpanded={false}
            />
          </div>,
        ];
      }
      const sessionRows = (nodes: SessionNode[], depth: number) =>
        flattenSessionTree(nodes, folded, depth).map((row) => (
          <SessionRow
            key={row.session.id}
            session={row.session}
            openInPane={openIds.has(row.session.id)}
            depth={row.depth}
            trail={row.trail}
            foldable={row.childCount}
            folded={row.folded}
            onToggleFold={onToggleFold}
            // Nested rows name their project only when it differs from the top row's.
            projectLine={
              row.depth === 0 || row.session.projectId !== entry.projectId
                ? lineFor(row.session.projectId, row.session.cwd)
                : undefined
            }
          />
        ));
      if (entry.kind === "schedule") {
        const line = lineFor(entry.projectId);
        return [
          <ScheduleRow key={entry.key} schedule={entry.schedule} color={line?.color}>
            {line ? <SessionProjectLine line={line} /> : null}
          </ScheduleRow>,
          ...sessionRows(entry.nodes, 1),
        ];
      }
      if (entry.kind === "extension") {
        const line = lineFor(entry.projectId);
        return [
          <div key={entry.key} className="min-w-0">
            {line ? (
              <div {...vtKey(`line-${entry.key}`)}>
                <SessionProjectLine line={line} className="px-3 pt-0.5" />
              </div>
            ) : null}
            <ExtensionRunsRow
              extensionId={entry.extensionId}
              sessions={entry.sessions}
              openIds={openIds}
              vtId={entry.key}
            />
          </div>,
        ];
      }
      return sessionRows([entry.node], 0);
    },
    [folded, lineFor, projectById, roles, clis, openIds]
  );

  // Rows are built only when the arrangement, folds or rows themselves change,
  // not on every status flip (rows follow their own status).
  const body = useMemo(() => {
    const shown = INBOX_SECTIONS[groupBy]
      .map((section) => ({
        ...section,
        entries: (arranged.find((a) => a.id === section.id)?.keys ?? [])
          .map((key) => entryByKey.get(key))
          .filter((e): e is Entry => e !== undefined),
      }))
      .filter((section) => section.entries.length > 0);
    if (shown.length === 0) {
      return <div className="px-2.5 py-1 text-meta text-muted-foreground/70">No sessions yet</div>;
    }
    return shown.map((section) => {
      const foldKey = `inbox:${groupBy}:${section.id}`;
      const isFolded = folded.has(foldKey);
      // A folded section still shows what holds the session you are in.
      const visible = isFolded ? section.entries.filter((e) => e.key === focusedKey) : section.entries;
      return (
        <div key={section.id} className="flex min-w-0 flex-col">
          <InboxSectionHeader
            label={section.label}
            count={section.entries.length}
            folded={isFolded}
            onToggle={() => glideSidebar(() => toggleFolded(foldKey))}
          />
          <div className="flex min-w-0 flex-col gap-1 py-0.5">{visible.flatMap(renderEntry)}</div>
        </div>
      );
    });
  }, [arranged, entryByKey, folded, focusedKey, groupBy, renderEntry]);

  // ── Search: every match in one list, best first ─────────────────────────
  const searchHits = useMemo(() => {
    if (!query) return null;
    const orchestratorHits = scopedOrchestrators.filter(
      (t) =>
        t.status !== "archived" &&
        (textMatchesQuery(t.title, query) ||
          t.members.some((m) => textMatchesQuery(m.name || m.role, query)))
    );
    const latest = (s: SessionInfo) => activityAt[s.id] || startedAt.get(s.id) || 0;
    const byTitle = listed
      .filter((s) => sessionMatchesQuery(s, query) || textMatchesQuery(projectById.get(s.projectId)?.name, query))
      .sort((a, b) => latest(b) - latest(a));
    const titled = new Set(byTitle.map((s) => s.id));
    const byConversation = listed.filter(
      (s) => !titled.has(s.id) && matchedOnlyInConversation(s, query, contentIds)
    );
    const scheduleHits = scopedSchedules.filter((a) => textMatchesQuery(a.name, query));
    return { orchestratorHits, scheduleHits, byTitle, byConversation };
    // activityAt is read for order only; a status flip shouldn't reshuffle results.
  }, [query, scopedOrchestrators, scopedSchedules, listed, contentIds, projectById, startedAt]);

  const hitCount = searchHits
    ? searchHits.orchestratorHits.length +
      searchHits.scheduleHits.length +
      searchHits.byTitle.length +
      searchHits.byConversation.length
    : 0;
  useReportSidebarHit("projects", !query || hitCount > 0);

  if (searchHits) {
    if (hitCount === 0) return null;
    return (
      <div ref={listRef} className="mt-1.5 flex min-w-0 flex-col gap-1">
        {searchHits.orchestratorHits.map((orchestrator) =>
          renderEntry({
            kind: "orchestrator",
            key: `orchestrator:${orchestrator.id}`,
            orchestrator,
            ids: [],
            projectId: orchestrator.projectId || "",
            pinned: false,
          })
        )}
        {searchHits.scheduleHits.map((schedule) =>
          renderEntry({
            kind: "schedule",
            key: `schedule:${schedule.id}`,
            schedule,
            nodes: [],
            ids: [],
            projectId: schedule.projectId,
            pinned: false,
          })
        )}
        {searchHits.byTitle.map((s) => (
          <SessionRow key={s.id} session={s} openInPane={openIds.has(s.id)} projectLine={lineFor(s.projectId, s.cwd)} />
        ))}
        {searchHits.byConversation.length > 0 ? (
          <>
            <div className="flex items-center gap-1.5 px-3 pb-0.5 pt-1.5 text-meta uppercase tracking-wider text-muted-foreground/70">
              <MessageSquareText className="size-3" aria-hidden />
              In conversation
            </div>
            {searchHits.byConversation.map((s) => (
              <SessionRow key={s.id} session={s} openInPane={openIds.has(s.id)} projectLine={lineFor(s.projectId, s.cwd)} />
            ))}
          </>
        ) : null}
      </div>
    );
  }

  return (
    // The pointer resting on the list holds it still.
    <div
      ref={listRef}
      className="mt-1.5 flex min-w-0 flex-col gap-1.5"
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
    >
      {body}
    </div>
  );
}
