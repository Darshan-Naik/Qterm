import { useMemo } from "react";
import { projectAccent } from "@/lib/projectColors";
import { isUnbound } from "@/lib/sessions";
import { tabProjectId } from "@/lib/workspaceTabs";
import { useUI } from "@/store/ui";

/** The project colour of each tab that has one: a session's, or its orchestrator's or automation's. */
export function useTabColors(tabIds: readonly string[]): ReadonlyMap<string, string> {
  const sessions = useUI((s) => s.sessions);
  const projects = useUI((s) => s.projects);
  const tabProjects = useUI((s) => s.workspaceTabProjects);

  return useMemo(() => {
    const out = new Map<string, string>();
    for (const tabId of tabIds) {
      const projectId = tabProjectId(tabId, sessions, tabProjects);
      const color = projectId && !isUnbound(projectId) && projects.find((p) => p.id === projectId)?.color;
      if (color) out.set(tabId, projectAccent(color));
    }
    return out;
  }, [tabIds, sessions, projects, tabProjects]);
}
