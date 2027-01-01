import { useMemo } from "react";
import { useBotSpace } from "@/hooks/useBotSpace";
import { botOfTab } from "@/lib/botSpace";
import { projectAccent } from "@/lib/projectColors";
import { isUnbound } from "@/lib/sessions";
import { tabProjectId } from "@/lib/workspaceTabs";
import { useUI } from "@/store/ui";

/** Each tab's colour: its bot's in a bot's space, else its project's when it is in one. */
export function useTabColors(tabIds: readonly string[]): ReadonlyMap<string, string> {
  const sessions = useUI((s) => s.sessions);
  const projects = useUI((s) => s.projects);
  const tabProjects = useUI((s) => s.workspaceTabProjects);

  const space = useBotSpace();

  return useMemo(() => {
    const out = new Map<string, string>();
    for (const tabId of tabIds) {
      const bot = botOfTab(tabId, space);
      if (bot?.color) {
        out.set(tabId, bot.color);
        continue;
      }
      const projectId = tabProjectId(tabId, sessions, tabProjects);
      const color = projectId && !isUnbound(projectId) && projects.find((p) => p.id === projectId)?.color;
      if (color) out.set(tabId, projectAccent(color));
    }
    return out;
  }, [tabIds, sessions, projects, tabProjects, space]);
}
