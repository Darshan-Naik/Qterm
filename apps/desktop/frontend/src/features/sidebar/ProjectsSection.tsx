import { useMemo, useState } from "react";
import { FolderPlus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WithTooltip } from "@/components/ui/tooltip";
import { uiStore, useUI, type ProjectGroupInfo, type ProjectInfo } from "@/store/ui";
import {
  AddProject,
  CreateProjectGroup,
  PickFolder,
} from "../../../wailsjs/go/main/App";
import { cn } from "@/lib/utils";
import { isUnbound } from "@/lib/sessions";
import { sortProjectsByAdded } from "@/lib/sessionTitles";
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
  const query = useSidebarQuery();
  const [creatingGroup, setCreatingGroup] = useState(false);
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
          : bucket.projects.filter((project) =>
              projectMatchesSidebarQuery(project, sessions, query)
            );
        return { ...bucket, projects: next };
      })
      .filter((bucket) => bucket.projects.length > 0);
  }, [buckets, query, sessions]);
  const listedCount = listed.reduce((sum, bucket) => sum + bucket.projects.length, 0);
  useReportSidebarHit("projects", !query || listedCount > 0);

  const addProject = async () => {
    const path = await PickFolder();
    if (!path) return;
    const p = await AddProject(path, "");
    uiStore.set({
      projects: sortProjectsByAdded([...uiStore.get().projects, p]),
    });
  };

  const addGroup = async () => {
    if (creatingGroup) return;
    setCreatingGroup(true);
    try {
      const name = window.prompt("Group name", "Group");
      if (!name?.trim()) return;
      const g = await CreateProjectGroup(name.trim());
      uiStore.set({
        projectGroups: [...uiStore.get().projectGroups, g],
      });
    } finally {
      setCreatingGroup(false);
    }
  };

  if (query && listedCount === 0) return null;

  return (
    <div className={cn(unboundSessions.length > 0 ? "mt-4" : "mt-2")}>
      <div
        className={cn(
          "sticky top-0 z-20 -mx-3 flex items-center bg-sidebar px-3",
          SIDEBAR_PROJECTS_STICKY_H,
          SIDEBAR_STICKY_SEAL
        )}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1 px-1">
          <div className="min-w-0 flex-1 px-1.5 text-[12px] leading-none text-muted-foreground">
            Projects
            <span className="ml-1.5 tabular-nums opacity-60">{listedCount}</span>
          </div>
          <WithTooltip label="New group">
            <Button
              size="icon"
              variant="ghost"
              className="size-7 shrink-0 text-muted-foreground opacity-75"
              disabled={creatingGroup}
              onClick={() => void addGroup()}
            >
              <Plus className="size-4" />
            </Button>
          </WithTooltip>
          <WithTooltip label="Add project">
            <Button
              size="icon"
              variant="ghost"
              className="size-7 shrink-0 text-muted-foreground opacity-75"
              onClick={() => void addProject()}
            >
              <FolderPlus className="size-4" />
            </Button>
          </WithTooltip>
        </div>
      </div>
      {listed.map((bucket) => (
        <div key={bucket.key || "ungrouped"} className="mb-1">
          {bucket.label ? (
            <div className="px-2.5 pb-0.5 pt-2 text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground/60">
              {bucket.label}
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
    </div>
  );
}
