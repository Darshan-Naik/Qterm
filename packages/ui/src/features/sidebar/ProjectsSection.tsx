import { inBotSpace } from "@/lib/botSpace";
import { useEffect, useMemo, useState } from "react";
import { FolderPlus, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ContextMenuItem } from "@/components/ui/context-menu";
import { IconButton } from "@/components/ui/icon-button";
import { uiStore, useUI, type ProjectGroupInfo } from "@/store/ui";
import {
  CreateProjectGroup,
  RemoveProjectGroup,
  RenameProjectGroup,
} from "../../../wailsjs/go/main/App";
import { confirm } from "@/lib/confirm";
import { isMachineHome } from "@/lib/machineNames";
import { addProjectFolder } from "@/lib/menuActions";
import { NAV_ROW_FOCUS } from "@/lib/navRows";
import { cn } from "@/lib/utils";
import { useTransitionedList, vtKey } from "@/lib/viewTransition";
import { DEFAULT_SCOPE, isUnbound } from "@/lib/sessions";
import { isPanelTerminal } from "@/lib/terminalDrawerState";
import { useSidebarSchedules } from "@/features/schedules";
import { MachineMenuItems, MachineReconnect } from "@/features/machines";
import { useOrchestratorsData } from "@/features/orchestrators";
import { ProjectGroupDialog } from "./ProjectGroupDialog";
import { PlaceHeader } from "./PlaceHeader";
import { projectBuckets, projectSections } from "./projectBuckets";
import { ProjectRow } from "./ProjectRow";
import { useReportSidebarHit, useSidebarContentMatches, useSidebarQuery } from "./SidebarFilter";
import { projectMatchesSidebarQuery, sessionMatchesQuery, textMatchesQuery } from "./sidebarQuery";
import { useListedProjects } from "./useListedProjects";
import { useSessionsByPlace } from "./useSessionsByPlace";
import {
  SIDEBAR_PROJECTS_STICKY_H,
  SIDEBAR_STICKY_SEAL,
} from "./sidebarLayout";

const GROUP_ACTION =
  "size-5 opacity-0 [&_svg]:size-3 group-hover/grp:opacity-100 group-has-[:focus-visible]/grp:opacity-100 pointer-coarse:size-10 pointer-coarse:opacity-100 pointer-coarse:[&_svg]:size-4";

export function ProjectsSection() {
  const { projects, groups } = useListedProjects();
  const sessions = useUI((s) => s.sessions);
  const sidebarSessions = useMemo(
    () => sessions.filter((s) => !isPanelTerminal(s)),
    [sessions]
  );
  const { orchestrators } = useOrchestratorsData();
  const schedules = useSidebarSchedules();
  const query = useSidebarQuery();
  const contentIds = useSidebarContentMatches().ids;
  const [groupDialog, setGroupDialog] = useState<
    | { mode: "create" }
    | { mode: "rename"; group: ProjectGroupInfo }
    | null
  >(null);

  const homeMatchesQuery = useMemo(() => {
    if (!query) return true;
    if (textMatchesQuery("Home", query)) return true;
    if (
      sidebarSessions.some(
        (s) =>
          isUnbound(s.projectId) &&
          !inBotSpace(s) &&
          sessionMatchesQuery(s, query, contentIds)
      )
    ) {
      return true;
    }
    if (schedules.some((a) => isUnbound(a.projectId) && textMatchesQuery(a.name, query))) return true;
    return orchestrators.some(
      (t) =>
        isUnbound(t.projectId || "") &&
        (textMatchesQuery(t.title, query) ||
          t.members.some((m) => textMatchesQuery(m.name || m.role, query)))
    );
  }, [query, sidebarSessions, orchestrators, schedules, contentIds]);

  const buckets = useMemo(() => projectBuckets(projects, groups), [projects, groups]);

  const listed = useMemo(() => {
    if (!query) return buckets;
    return buckets
      .map((bucket) => {
        const groupHit = !!bucket.label && textMatchesQuery(bucket.label, query);
        const next = groupHit
          ? bucket.projects
          : bucket.projects.filter(
              (project) =>
                projectMatchesSidebarQuery(project, sidebarSessions, query, contentIds) ||
                schedules.some((a) => a.projectId === project.id && textMatchesQuery(a.name, query)) ||
                orchestrators.some(
                  (t) =>
                    t.projectId === project.id &&
                    (textMatchesQuery(t.title, query) ||
                      t.members.some((m) => textMatchesQuery(m.name || m.role, query)))
                )
            );
        return { ...bucket, projects: next };
      })
      .filter((bucket) => bucket.projects.length > 0);
  }, [buckets, query, sidebarSessions, orchestrators, schedules, contentIds]);
  // Projects added, removed, moved or regrouped glide; a search swaps at once.
  const order = useMemo(
    () => listed.map((b) => `${b.key}:${b.projects.map((p) => p.id).join(",")}`).join("|"),
    [listed]
  );
  const shownBuckets = useTransitionedList(listed, order, !query);
  const sections = useMemo(() => projectSections(shownBuckets), [shownBuckets]);
  // A heading for this Mac is only worth its room beside another computer's.
  const byComputer = groups.some((g) => g.machine);
  const collapsed = useUI((s) => s.collapsedProjects);
  const sessionsAt = useSessionsByPlace();
  const listedCount = listed.reduce((sum, bucket) => sum + bucket.projects.length, 0);
  useReportSidebarHit("projects", !query || homeMatchesQuery || listedCount > 0);

  useEffect(() => {
    const onNewGroup = () => setGroupDialog({ mode: "create" });
    window.addEventListener("qterm:new-project-group", onNewGroup);
    return () => window.removeEventListener("qterm:new-project-group", onNewGroup);
  }, []);

  const removeGroup = async (group: ProjectGroupInfo) => {
    const ok = await confirm({
      title: `Delete group "${group.name}"?`,
      description: "Projects inside this group will stay in your sidebar ungrouped.",
      confirmLabel: "Delete group",
      destructive: true,
    });
    if (!ok) return;
    try {
      await RemoveProjectGroup(group.id);
      const st = uiStore.get();
      uiStore.set({
        projectGroups: st.projectGroups.filter((g) => g.id !== group.id),
        projects: st.projects.map((p) => (p.groupId === group.id ? { ...p, groupId: undefined } : p)),
      });
    } catch (e) {
      toast.error(String((e as { message?: string })?.message || e || "Could not delete group"));
    }
  };

  if (query && !homeMatchesQuery && listedCount === 0) return null;

  return (
    <div className="mt-1.5 min-w-0">
      <div
        className={cn(
          "sticky top-0 z-20 -ml-2 flex items-center bg-sidebar pl-2",
          SIDEBAR_PROJECTS_STICKY_H,
          SIDEBAR_STICKY_SEAL
        )}
        {...vtKey("projects-heading")}
      >
        <div className="min-w-0 flex-1 px-2 text-meta font-medium leading-none text-muted-foreground/70">
          Projects
        </div>
      </div>

      {sections.map((section) => {
        const folded = byComputer && !query && !!collapsed[section.key];
        const hits = section.buckets.reduce((n, bucket) => n + bucket.projects.length, 0);
        if (query && hits === 0 && (section.machine || !homeMatchesQuery)) return null;
        return (
          <div key={section.key} className={cn("min-w-0", byComputer && "mb-1.5")}>
            {byComputer ? (
              <PlaceHeader
                machineId={section.machine}
                foldKey={section.key}
                name={section.name}
                folded={folded}
                sessionIds={sessionsAt(section.key)}
                menu={
                  section.machine ? (
                    <MachineMenuItems machineId={section.machine} />
                  ) : (
                    <ContextMenuItem onClick={() => void addProjectFolder()}>
                      <FolderPlus className="size-3.5" />
                      Add project
                    </ContextMenuItem>
                  )
                }
              >
                {section.machine ? <MachineReconnect machineId={section.machine} /> : null}
              </PlaceHeader>
            ) : null}
            {folded ? null : (
              <>
                {/* Built-in Home project for root sessions, pinned above user projects. */}
                {!section.machine && homeMatchesQuery ? (
                  <ProjectRow key={DEFAULT_SCOPE} id={DEFAULT_SCOPE} name="Home" path="" isHome />
                ) : null}
                {!section.machine && !query && !projects.some((p) => !p.machine) ? (
                  <button
                    type="button"
                    data-nav-row=""
                    className={cn(
                      "mt-0.5 flex h-8 w-full min-w-0 cursor-pointer items-center gap-2 rounded-md pl-2 pr-1 text-left text-read leading-tight text-muted-foreground hover:bg-hover hover:text-foreground",
                      NAV_ROW_FOCUS
                    )}
                    onClick={() => void addProjectFolder()}
                  >
                    <span className="flex size-[18px] shrink-0 items-center justify-center">
                      <FolderPlus className="size-4" aria-hidden />
                    </span>
                    <span className="truncate">Add project</span>
                  </button>
                ) : null}
                {section.buckets.map((bucket) => (
                  <div key={bucket.key || "ungrouped"} className="mb-1 min-w-0">
                    {bucket.label && bucket.group && !bucket.group.machine ? (
                      <div
                        className="group/grp flex min-w-0 items-center gap-1 px-2.5 pb-0.5 pt-2"
                        {...vtKey(`group-${bucket.key}`)}
                      >
                        <span className="min-w-0 flex-1 truncate text-meta font-medium text-muted-foreground/70">
                          {bucket.label}
                        </span>
                        <IconButton
                          label={`Rename group ${bucket.label}`}
                          className={GROUP_ACTION}
                          onClick={() => setGroupDialog({ mode: "rename", group: bucket.group! })}
                        >
                          <Pencil />
                        </IconButton>
                        <IconButton
                          label={`Delete group ${bucket.label}`}
                          tone="danger"
                          className={GROUP_ACTION}
                          onClick={() => void removeGroup(bucket.group!)}
                        >
                          <Trash2 />
                        </IconButton>
                      </div>
                    ) : null}
                    {bucket.projects.map((p) => (
                      <ProjectRow
                        key={p.id}
                        id={p.id}
                        name={isMachineHome(p.id) ? "Home" : p.name}
                        path={p.path}
                        color={p.color}
                        revealAll={!!query && !!bucket.label && textMatchesQuery(bucket.label, query)}
                      />
                    ))}
                  </div>
                ))}
              </>
            )}
          </div>
        );
      })}

      <ProjectGroupDialog
        open={!!groupDialog}
        title={groupDialog?.mode === "rename" ? "Rename project group" : "New project group"}
        initialName={groupDialog?.mode === "rename" ? groupDialog.group.name : ""}
        submitLabel={groupDialog?.mode === "rename" ? "Save" : "Create"}
        onOpenChange={(open) => {
          if (!open) setGroupDialog(null);
        }}
        onSubmit={async (name) => {
          if (groupDialog?.mode === "rename") {
            await RenameProjectGroup(groupDialog.group.id, name);
            uiStore.set({
              projectGroups: uiStore
                .get()
                .projectGroups.map((g) => (g.id === groupDialog.group.id ? { ...g, name } : g)),
            });
            return;
          }
          const g = await CreateProjectGroup(name);
          uiStore.set({
            projectGroups: [...uiStore.get().projectGroups, g],
          });
        }}
      />
    </div>
  );
}
