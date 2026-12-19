import { useMemo } from "react";
import { useUI } from "@/store/ui";
import { DEFAULT_SCOPE } from "@/lib/sessions";
import { InboxView } from "./InboxView";
import { ProjectRow } from "./ProjectRow";

/**
 * One-project layout: the column is headed by the project you are in, with
 * its new-session action and menu, and lists only its sessions.
 */
export function OneProjectColumn({ projectId }: { projectId: string }) {
  const groupBy = useUI((s) => s.sidebarGroupBy);
  const projects = useUI((s) => s.projects);
  const project = useMemo(() => projects.find((p) => p.id === projectId), [projects, projectId]);
  const mode = groupBy === "project" ? "open" : "header";

  return (
    <div className="min-w-0">
      {project ? (
        <ProjectRow
          key={project.id}
          id={project.id}
          name={project.name}
          path={project.path}
          color={project.color}
          groupId={project.groupId}
          mode={mode}
        />
      ) : (
        <ProjectRow key={DEFAULT_SCOPE} id={DEFAULT_SCOPE} name="Home" path="" isHome mode={mode} />
      )}
      {groupBy !== "project" ? <InboxView groupBy={groupBy} projectId={projectId} /> : null}
    </div>
  );
}
