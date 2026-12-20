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
import { DEFAULT_SCOPE, isUnbound } from "@/lib/sessions";
import { isPanelTerminal } from "@/lib/terminalDrawerState";
import { sidebarAutomations, type Automation } from "@/features/automations";
import { useOrchestratorsData } from "@/features/orchestrators";
import { useAutomations } from "@/queries";
import { ProjectGroupDialog } from "./ProjectGroupDialog";
import { ProjectRow } from "./ProjectRow";
import { useBotOwnSessionIds } from "./SessionLocks";
import { useReportSidebarHit, useSidebarContentMatches, useSidebarQuery } from "./SidebarFilter";
import { projectMatchesSidebarQuery, sessionMatchesQuery, textMatchesQuery } from "./sidebarQuery";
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
  const sidebarSessions = useMemo(
    () => sessions.filter((s) => !isPanelTerminal(s)),
    [sessions]
  );
  const { orchestrators } = useOrchestratorsData();
  const { data: automationsData } = useAutomations();
  const query = useSidebarQuery();
  const contentIds = useSidebarContentMatches().ids;
  const [groupDialog, setGroupDialog] = useState<
    | { mode: "create" }
    | { mode: "rename"; group: ProjectGroupInfo }
    | null
  >(null);

  const botOwnSessionIds = useBotOwnSessionIds();
  // Projects whose listed automations match by name, so they stay in a search.
  const automationHitProjects = useMemo(() => {
    if (!query) return new Set<string>();
    const hits = sidebarAutomations(
      automationsData as Automation[] | undefined,
      () => true,
      (name) => textMatchesQuery(name, query)
    );
    return new Set(hits.map((a) => a.projectId || ""));
  }, [automationsData, query]);
  const homeMatchesQuery = useMemo(() => {
    if (!query) return true;
    if (textMatchesQuery("Home", query)) return true;
    if (
      sidebarSessions.some(
        (s) =>
          isUnbound(s.projectId) &&
          !botOwnSessionIds.has(s.id) &&
          sessionMatchesQuery(s, query, contentIds)
      )
    ) {
      return true;
    }
    if ([...automationHitProjects].some((pid) => isUnbound(pid))) return true;
    return orchestrators.some(
      (t) =>
        isUnbound(t.projectId || "") &&
        (textMatchesQuery(t.title, query) ||
          t.members.some((m) => textMatchesQuery(m.name || m.role, query)))
    );
  }, [query, sidebarSessions, orchestrators, botOwnSessionIds, contentIds, automationHitProjects]);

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
                projectMatchesSidebarQuery(project, sidebarSessions, query, contentIds) ||
                automationHitProjects.has(project.id) ||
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
  }, [buckets, query, sidebarSessions, orchestrators, contentIds, automationHitProjects]);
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
          "sticky top-0 z-20 -mx-2 flex items-center bg-sidebar px-2",
          SIDEBAR_PROJECTS_STICKY_H,
          SIDEBAR_STICKY_SEAL
        )}
      >
        <div className="min-w-0 flex-1 px-2 text-[8.5px] font-medium uppercase leading-none tracking-wider text-muted-foreground/45">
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
          className="mt-0.5 flex h-8 w-full min-w-0 cursor-pointer items-center gap-2 rounded-md px-2 text-left text-[13px] leading-tight text-muted-foreground hover:bg-muted/40 hover:text-foreground"
          onClick={() => void addProjectFolder()}
        >
          <FolderPlus className="size-3.5 shrink-0 opacity-70" />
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
