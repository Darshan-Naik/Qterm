import { useEffect, useMemo, useState } from "react";
import { FolderPlus, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { uiStore, useUI, type ProjectGroupInfo, type ProjectInfo } from "@/store/ui";
import {
  CreateProjectGroup,
  RemoveProjectGroup,
  RenameProjectGroup,
} from "../../../wailsjs/go/main/App";
import { confirm } from "@/lib/confirm";
import { addProjectFolder } from "@/lib/menuActions";
import { cn } from "@/lib/utils";
import { isUnbound } from "@/lib/sessions";
import { useTeamsData } from "@/features/teams";
import { ProjectGroupDialog } from "./ProjectGroupDialog";
import { ProjectRow } from "./ProjectRow";
import { useReportSidebarHit, useSidebarQuery } from "./SidebarFilter";
import { projectMatchesSidebarQuery, textMatchesQuery } from "./sidebarQuery";
import {
  SIDEBAR_PROJECTS_STICKY_H,
  SIDEBAR_STICKY_SEAL,
} from "./sidebarLayout";

type Bucket = {
  key: string;
  label: string | null;
  group: ProjectGroupInfo | null;
  projects: ProjectInfo[];
};

export function ProjectsSection() {
  const projects = useUI((s) => s.projects);
  const groups = useUI((s) => s.projectGroups);
  const sessions = useUI((s) => s.sessions);
  const { teams } = useTeamsData();
  const query = useSidebarQuery();
  const [groupDialog, setGroupDialog] = useState<
    | { mode: "create" }
    | { mode: "rename"; group: ProjectGroupInfo }
    | null
  >(null);

  const unboundSessions = useMemo(
    () => sessions.filter((s) => isUnbound(s.projectId)),
    [sessions]
  );

  const buckets = useMemo(() => {
    const byGroup = new Map<string, ProjectInfo[]>();
    const ungrouped: ProjectInfo[] = [];
    for (const p of projects) {
      if (p.groupId) {
        const list = byGroup.get(p.groupId) || [];
        list.push(p);
        byGroup.set(p.groupId, list);
      } else {
        ungrouped.push(p);
      }
    }
    const out: Bucket[] = [];
    for (const g of groups) {
      out.push({
        key: g.id,
        label: g.name,
        group: g,
        projects: byGroup.get(g.id) || [],
      });
      byGroup.delete(g.id);
    }
    // Orphan group ids still show under a quiet unlabeled bucket.
    for (const [id, list] of byGroup) {
      out.push({ key: id, label: null, group: null, projects: list });
    }
    if (ungrouped.length > 0 || out.length === 0) {
      out.push({ key: "", label: null, group: null, projects: ungrouped });
    }
    return out;
  }, [projects, groups]);

  const listed = useMemo(() => {
    if (!query) return buckets;
    return buckets
      .map((bucket) => {
        const groupHit = !!bucket.label && textMatchesQuery(bucket.label, query);
        const next = groupHit
          ? bucket.projects
          : bucket.projects.filter(
              (project) =>
                projectMatchesSidebarQuery(project, sessions, query) ||
                teams.some(
                  (t) =>
                    t.projectId === project.id &&
                    (textMatchesQuery(t.title, query) ||
                      t.members.some((m) => textMatchesQuery(m.name || m.role, query)))
                )
            );
        return { ...bucket, projects: next };
      })
      .filter((bucket) => bucket.projects.length > 0);
  }, [buckets, query, sessions, teams]);
  const listedCount = listed.reduce((sum, bucket) => sum + bucket.projects.length, 0);
  useReportSidebarHit("projects", !query || listedCount > 0);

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

  if (query && listedCount === 0) return null;

  return (
    <div className={cn("min-w-0", unboundSessions.length > 0 ? "mt-4" : "mt-2")}>
      <div
        className={cn(
          "sticky top-0 z-20 -mx-2 flex items-center bg-sidebar px-2",
          SIDEBAR_PROJECTS_STICKY_H,
          SIDEBAR_STICKY_SEAL
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1 px-1">
          <div className="min-w-0 flex-1 px-1.5 text-[10px] font-medium uppercase leading-none tracking-wider text-muted-foreground/70">
            Projects
            <span className="ml-1.5 tabular-nums opacity-70">{listedCount}</span>
          </div>
        </div>
      </div>

      {projects.length === 0 && !query ? (
        <button
          type="button"
          className="mt-0.5 flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-[13px] leading-snug text-muted-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-foreground"
          onClick={() => void addProjectFolder()}
        >
          <FolderPlus className="size-4 shrink-0 opacity-60" />
          <span className="truncate">Add project</span>
        </button>
      ) : null}

      {listed.map((bucket) => (
        <div key={bucket.key || "ungrouped"} className="mb-1 min-w-0">
          {bucket.label && bucket.group ? (
            <div className="group/grp flex min-w-0 items-center gap-1 px-2.5 pb-0.5 pt-2">
              <span className="min-w-0 flex-1 truncate text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground/65">
                {bucket.label}
              </span>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={`Rename group ${bucket.label}`}
                className="size-5 shrink-0 text-muted-foreground opacity-0 group-hover/grp:opacity-100 group-focus-within/grp:opacity-100"
                onClick={() => setGroupDialog({ mode: "rename", group: bucket.group! })}
              >
                <Pencil className="size-3" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label={`Delete group ${bucket.label}`}
                className="size-5 shrink-0 text-muted-foreground opacity-0 hover:text-destructive group-hover/grp:opacity-100 group-focus-within/grp:opacity-100"
                onClick={() => void removeGroup(bucket.group!)}
              >
                <Trash2 className="size-3" />
              </Button>
            </div>
          ) : null}
          {bucket.projects.map((p) => (
            <ProjectRow
              key={p.id}
              id={p.id}
              name={p.name}
              path={p.path}
              color={p.color}
              groupId={p.groupId}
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
