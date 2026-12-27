import { useMemo, useState } from "react";
import { Archive, ChevronRight } from "lucide-react";
import { Collapsible, CollapsibleContent } from "@/components/ui/collapsible";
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
  const archived = useUI((s) => s.archivedSessions);
  const projects = useUI((s) => s.projects);
  const { orchestrators } = useOrchestratorsData();
  const { data: schedulesData } = useSchedules();
  const query = useSidebarQuery();
  const contentIds = useSidebarContentMatches().ids;
  const [open, setOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});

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
    <div className="shrink-0 border-t border-border/60 bg-sidebar px-2 py-1">
      <Collapsible open={shown} onOpenChange={setOpen}>
        <div className="group/archive flex items-center gap-0.5">
          <button
            type="button"
            aria-expanded={shown}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md px-2 py-1 text-left text-[11.5px] text-muted-foreground transition-colors hover:bg-sidebar-accent/45 hover:text-sidebar-foreground"
            onClick={() => setOpen((v) => !v)}
          >
            <ChevronRight className={cn("size-3 shrink-0 transition-transform", shown && "rotate-90")} />
            <Archive className="size-3 shrink-0" />
            <span className="min-w-0 flex-1 truncate">Archived</span>
            <span className="tabular-nums text-muted-foreground/70">{total}</span>
          </button>
          {/* Only with the list open, so what it empties is in view. */}
          {shown && !query ? (
            <ArchiveDeleteAllMenu
              items={everything}
              className="mr-0.5 opacity-0 transition-opacity focus-visible:opacity-100 group-hover/archive:opacity-100 data-[state=open]:opacity-100"
            />
          ) : null}
        </div>
        <CollapsibleContent>
          <div className="max-h-[38vh] overflow-y-auto pb-1">
            {groups.map((group) => {
              const groupKey = group.key || "home";
              const groupOpen = !!query || !collapsedGroups[groupKey];
              const toggleGroup = () =>
                setCollapsedGroups((prev) => ({ ...prev, [groupKey]: !prev[groupKey] }));
              return (
                <Collapsible
                  key={groupKey}
                  open={groupOpen}
                  onOpenChange={(next) => setCollapsedGroups((prev) => ({ ...prev, [groupKey]: !next }))}
                  className="pt-1"
                >
                  <div className="group/archgrp flex h-6 items-center gap-0.5 pr-1">
                    <button
                      type="button"
                      aria-expanded={groupOpen}
                      onClick={toggleGroup}
                      className="flex h-6 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-left text-[10.5px] font-medium uppercase tracking-wider text-muted-foreground/80 transition-colors hover:bg-sidebar-accent/45 hover:text-sidebar-foreground"
                    >
                      <ChevronRight
                        className={cn("size-3 shrink-0 transition-transform", groupOpen && "rotate-90")}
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
                      <span className="tabular-nums text-muted-foreground/60 group-hover/archgrp:hidden">
                        {size(group)}
                      </span>
                    </button>
                    <ArchiveDeleteAllMenu
                      items={group}
                      scope={group.name}
                      className="hidden group-hover/archgrp:flex data-[state=open]:flex"
                    />
                  </div>
                  <CollapsibleContent>
                    {group.sessions.map((session) => (
                      <ArchivedSessionRow key={session.id} session={session} />
                    ))}
                    {group.orchestrators.map((orchestrator) => (
                      <ArchivedOrchestratorRow key={orchestrator.id} orchestrator={orchestrator} />
                    ))}
                    {group.schedules.map((schedule) => (
                      <ArchivedScheduleRow key={schedule.id} schedule={schedule} />
                    ))}
                  </CollapsibleContent>
                </Collapsible>
              );
            })}
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
