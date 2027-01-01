import { useCallback, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Archive, ChevronRight } from "lucide-react";
import { readDeviceRecord, writeDeviceJSON } from "@/lib/deviceStore";
import { machineOfPath } from "@/lib/machineNames";
import { useHiddenMachines } from "@/lib/machines";
import { CHEVRON_TURN, fold } from "@/lib/motion";
import { projectAccent } from "@/lib/projectColors";
import { cn } from "@/lib/utils";
import { useUI, type SessionInfo } from "@/store/ui";
import { ArchivedScheduleRow, type Schedule } from "@/features/schedules";
import { ArchivedOrchestratorRow, useOrchestratorsData, type OrchestratorItem } from "@/features/orchestrators";
import { useSchedules } from "@/queries";
import { ArchiveDeleteAllMenu } from "./ArchiveDeleteAllMenu";
import { ArchivedSessionRow } from "./ArchivedSessionRow";
import { useReportSidebarHit, useSidebarContentMatches, useSidebarQuery } from "./SidebarFilter";
import { textMatchesQuery } from "./sidebarQuery";

const ARCHIVED_COLLAPSED_KEY = "qterm.sidebar.archivedCollapsedProjects";

type ArchiveGroup = {
  key: string;
  name: string;
  color?: string;
  sessions: SessionInfo[];
  orchestrators: OrchestratorItem[];
  schedules: Schedule[];
};

/** Archived sessions, orchestrators and schedules docked under the tree, grouped by project in sidebar order. */
export function ArchivedSessionsSection() {
  const allArchived = useUI((s) => s.archivedSessions);
  const hidden = useHiddenMachines();
  const archived = useMemo(
    () => (hidden.size === 0 ? allArchived : allArchived.filter((s) => !hidden.has(machineOfPath(s.cwd)))),
    [allArchived, hidden]
  );
  const projects = useUI((s) => s.projects);
  const { orchestrators } = useOrchestratorsData();
  const { data: schedulesData } = useSchedules();
  const query = useSidebarQuery();
  const contentIds = useSidebarContentMatches().ids;
  const [open, setOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(() =>
    readDeviceRecord<boolean>(ARCHIVED_COLLAPSED_KEY)
  );

  const toggleGroup = useCallback((groupKey: string, nextOpen?: boolean) => {
    setCollapsedGroups((prev) => {
      const collapsed = nextOpen === undefined ? !prev[groupKey] : !nextOpen;
      const next = { ...prev };
      if (collapsed) next[groupKey] = true;
      else delete next[groupKey];
      writeDeviceJSON(ARCHIVED_COLLAPSED_KEY, next);
      return next;
    });
  }, []);

  const groups = useMemo(() => {
    const byProject = new Map<string, ArchiveGroup>();
    const slot = (projectId: string, name: string, id?: string): ArchiveGroup | null => {
      const project = projects.find((p) => p.id === projectId);
      if (
        query &&
        !textMatchesQuery(name, query) &&
        !(id && contentIds.has(id)) &&
        !textMatchesQuery(project?.name || (projectId ? "Project" : "Home"), query)
      ) {
        return null;
      }
      const key = project ? project.id : "";
      let g = byProject.get(key);
      if (!g) {
        g = { key, name: "", sessions: [], orchestrators: [], schedules: [] };
        byProject.set(key, g);
      }
      return g;
    };
    for (const s of archived) slot(s.projectId, s.name, s.id)?.sessions.push(s);
    for (const t of orchestrators) if (t.archivedAt) slot(t.projectId || "", t.title)?.orchestrators.push(t);
    for (const a of (schedulesData as Schedule[] | undefined) || []) {
      if (a.archivedAt) slot(a.projectId, a.name)?.schedules.push(a);
    }
    const out: ArchiveGroup[] = [];
    for (const p of projects) {
      const g = byProject.get(p.id);
      if (g) out.push({ ...g, name: p.name, color: projectAccent(p.color) });
    }
    const loose = byProject.get("");
    if (loose) out.push({ ...loose, name: "Home" });
    return out;
  }, [archived, orchestrators, schedulesData, projects, query, contentIds]);

  const size = (g: ArchiveGroup) => g.sessions.length + g.orchestrators.length + g.schedules.length;
  const total = groups.reduce((sum, g) => sum + size(g), 0);
  // The whole archive, for the heading's bin (shown only unfiltered, so the
  // groups hold all of it).
  const everything = useMemo(
    () => ({
      sessions: groups.flatMap((g) => g.sessions),
      orchestrators: groups.flatMap((g) => g.orchestrators),
      schedules: groups.flatMap((g) => g.schedules),
    }),
    [groups]
  );
  useReportSidebarHit("archive", !query || total > 0);

  if (total === 0) return null;
  const shown = !!query || open;

  return (
    <div className="relative z-30 shrink-0 border-t border-border/60 bg-sidebar px-2 py-1" data-vt-cover="archive">
      <div className="group/archive relative flex items-center">
        <button
          type="button"
          data-nav-row=""
          aria-expanded={shown}
          className="focus-ring-inset flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-left text-xs text-muted-foreground transition-colors hover:bg-hover hover:text-foreground"
          onClick={() => setOpen((v) => !v)}
          onKeyDown={(event) => {
            if (event.key === "ArrowRight" && !shown) {
              event.preventDefault();
              setOpen(true);
            } else if (event.key === "ArrowLeft" && shown) {
              event.preventDefault();
              setOpen(false);
            }
          }}
        >
          <ChevronRight className={cn("size-3 shrink-0", CHEVRON_TURN, shown && "rotate-90")} />
          <Archive className="size-3 shrink-0" />
          <span className="min-w-0 flex-1 truncate">Archived</span>
          <span
            className={cn(
              "tabular-nums text-muted-foreground/70 transition-opacity",
              shown &&
                !query &&
                "group-hover/archive:opacity-0 group-has-[[data-state=open]]/archive:opacity-0 group-has-[[aria-label]:focus-visible]/archive:opacity-0 pointer-coarse:opacity-0"
            )}
          >
            {total}
          </span>
        </button>
        {/* Only with the list open, so what it empties is in view. */}
        {shown && !query ? (
          <ArchiveDeleteAllMenu
            items={everything}
            className="absolute right-1 top-1/2 z-10 -translate-y-1/2 opacity-0 transition-opacity focus-visible:opacity-100 group-hover/archive:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-100"
          />
        ) : null}
      </div>
      <AnimatePresence initial={false}>
        {shown ? (
          <motion.div key="archived" {...fold} className="overflow-hidden">
            <div className="flex max-h-[38vh] flex-col gap-0.5 overflow-y-auto pt-0.5">
              {groups.map((group) => {
                const groupKey = group.key || "home";
                const groupOpen = !!query || !collapsedGroups[groupKey];
                return (
                  <div key={groupKey}>
                    <div className="group/archgrp relative flex h-6 items-center">
                      <button
                        type="button"
                        data-nav-row=""
                        aria-expanded={groupOpen}
                        onClick={() => toggleGroup(groupKey)}
                        onKeyDown={(event) => {
                          if (event.key === "ArrowRight" && !groupOpen) {
                            event.preventDefault();
                            toggleGroup(groupKey, true);
                          } else if (event.key === "ArrowLeft" && groupOpen) {
                            event.preventDefault();
                            toggleGroup(groupKey, false);
                          }
                        }}
                        className="focus-ring-inset flex h-6 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md px-2 text-left text-meta font-medium text-muted-foreground/80 transition-colors hover:bg-hover hover:text-foreground"
                      >
                        <ChevronRight
                          className={cn("size-3 shrink-0", CHEVRON_TURN, groupOpen && "rotate-90")}
                        />
                        <span
                          aria-hidden
                          className="size-2 shrink-0 rounded-[3px]"
                          style={{
                            backgroundColor: group.color || "var(--muted-foreground)",
                            opacity: group.color ? 1 : 0.4,
                          }}
                        />
                        <span className="min-w-0 flex-1 truncate">{group.name}</span>
                        <span className="tabular-nums text-muted-foreground/70 transition-opacity group-hover/archgrp:opacity-0 group-has-[[data-state=open]]/archgrp:opacity-0 group-has-[[aria-label]:focus-visible]/archgrp:opacity-0 pointer-coarse:opacity-0">
                          {size(group)}
                        </span>
                      </button>
                      <ArchiveDeleteAllMenu
                        items={group}
                        scope={group.name}
                        className="absolute right-1 top-1/2 z-10 -translate-y-1/2 opacity-0 transition-opacity focus-visible:opacity-100 group-hover/archgrp:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-100"
                      />
                    </div>
                    <AnimatePresence initial={false}>
                      {groupOpen ? (
                        <motion.div key={`archived-group:${groupKey}`} {...fold} className="overflow-hidden">
                          {/* One archived or restored slides the rest; a search swaps at once. */}
                          <AnimatePresence initial={false}>
                            {group.sessions.map((session) => (
                              <motion.div key={session.id} {...(query ? {} : fold)} className="overflow-hidden">
                                <ArchivedSessionRow session={session} />
                              </motion.div>
                            ))}
                          </AnimatePresence>
                          {group.orchestrators.map((orchestrator) => (
                            <ArchivedOrchestratorRow key={orchestrator.id} orchestrator={orchestrator} />
                          ))}
                          {group.schedules.map((schedule) => (
                            <ArchivedScheduleRow key={schedule.id} schedule={schedule} />
                          ))}
                        </motion.div>
                      ) : null}
                    </AnimatePresence>
                  </div>
                );
              })}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
