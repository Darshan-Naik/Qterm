import { inBotSpace } from "@/lib/botSpace";
import { useEffect, useMemo, useState } from "react";
import { FolderPlus, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { IconButton } from "@/components/ui/icon-button";
import { uiStore, useUI, type ProjectGroupInfo } from "@/store/ui";
import {
  CreateProjectGroup,
  RemoveProjectGroup,
  RenameProjectGroup,
} from "../../../wailsjs/go/main/App";
import { confirm } from "@/lib/confirm";
import { addProjectFolder } from "@/lib/menuActions";
import { NAV_ROW_FOCUS } from "@/lib/navRows";
import { cn } from "@/lib/utils";
import { useTransitionedList, vtKey } from "@/lib/viewTransition";
import { DEFAULT_SCOPE, isUnbound } from "@/lib/sessions";
import { isPanelTerminal } from "@/lib/terminalDrawerState";
import { useSidebarSchedules } from "@/features/schedules";
import { MachineGroupHeader } from "@/features/machines";
import { useOrchestratorsData } from "@/features/orchestrators";
import { ProjectGroupDialog } from "./ProjectGroupDialog";
import { projectBuckets } from "./projectBuckets";
import { ProjectRow } from "./ProjectRow";
import { useReportSidebarHit, useSidebarContentMatches, useSidebarQuery } from "./SidebarFilter";
import { projectMatchesSidebarQuery, sessionMatchesQuery, textMatchesQuery } from "./sidebarQuery";
import {
  SIDEBAR_PROJECTS_STICKY_H,
  SIDEBAR_STICKY_SEAL,
} from "./sidebarLayout";

export function ProjectsSection() {
  const projects = useUI((s) => s.projects);
  const groups = useUI((s) => s.projectGroups);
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
        <div className="min-w-0 flex-1 px-2 text-tiny font-medium uppercase leading-none tracking-wider text-muted-foreground/70">
          Projects
        </div>
      </div>

      {/* Built-in Home project for root sessions, pinned above user projects. */}
      {homeMatchesQuery ? (
        <ProjectRow key={DEFAULT_SCOPE} id={DEFAULT_SCOPE} name="Home" path="" isHome />
      ) : null}

      {projects.length === 0 && !query ? (
        <button
          type="button"
          data-nav-row=""
          className={cn(
            "mt-0.5 flex h-8 w-full min-w-0 cursor-pointer items-center gap-2 px-2 text-left text-sm leading-tight text-muted-foreground hover:bg-hover hover:text-foreground",
            NAV_ROW_FOCUS
          )}
          onClick={() => void addProjectFolder()}
        >
          <FolderPlus className="size-3.5 shrink-0 opacity-70" />
          <span className="truncate">Add project</span>
        </button>
      ) : null}

      {shownBuckets.map((bucket) => (
        <div key={bucket.key || "ungrouped"} className="mb-1 min-w-0">
          {bucket.label && bucket.group ? (
            <div
              className="group/grp flex min-w-0 items-center gap-1 px-2.5 pb-0.5 pt-2"
              {...vtKey(`group-${bucket.key}`)}
            >
              {bucket.group.machine ? (
                <MachineGroupHeader machineId={bucket.group.machine} name={bucket.label} />
              ) : (
                <>
                  <span className="min-w-0 flex-1 truncate text-meta font-medium uppercase tracking-[0.08em] text-muted-foreground/70">
                    {bucket.label}
                  </span>
                  <IconButton
                    label={`Rename group ${bucket.label}`}
                    className="size-5 opacity-0 [&_svg]:size-3 group-hover/grp:opacity-100 group-focus-within/grp:opacity-100"
                    onClick={() => setGroupDialog({ mode: "rename", group: bucket.group! })}
                  >
                    <Pencil />
                  </IconButton>
                  <IconButton
                    label={`Delete group ${bucket.label}`}
                    tone="danger"
                    className="size-5 opacity-0 [&_svg]:size-3 group-hover/grp:opacity-100 group-focus-within/grp:opacity-100"
                    onClick={() => void removeGroup(bucket.group!)}
                  >
                    <Trash2 />
                  </IconButton>
                </>
              )}
            </div>
          ) : null}
          {bucket.projects.map((p) => (
            <ProjectRow
              key={p.id}
              id={p.id}
              name={p.name}
              path={p.path}
              color={p.color}
              revealAll={!!query && !!bucket.label && textMatchesQuery(bucket.label, query)}
            />
          ))}
        </div>
      ))}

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
