import { useMemo } from "react";
import { isUnbound } from "@/lib/sessions";
import { useBots } from "@/queries";
import { useUI, type ProjectInfo, type SessionInfo } from "@/store/ui";
import { contextBreadcrumb, type CrumbSegment } from "./breadcrumb";
import { useTabTitle } from "./useTabTitle";

export type WorkspacePlace = {
  session: SessionInfo | undefined;
  /** The project the window is in; none under Home or in a bot's own chat. */
  project: ProjectInfo | undefined;
  /** The checkout in front: the session's folder, else the project's. */
  gitPath: string;
  segments: CrumbSegment[];
};

/** Where the user is: what the breadcrumb says and what the bars' git items act on. */
export function useWorkspacePlace(): WorkspacePlace {
  const session = useUI((s) => s.sessions.find((x) => x.id === s.focusedSessionId));
  const tabTitle = useTabTitle(useUI((s) => s.focusedSessionId));
  const inProject = !!session && !isUnbound(session.projectId);
  const project = useUI((s) => {
    // A session's own project, or the active one while no session is in front.
    if (session) return inProject ? s.projects.find((p) => p.id === session.projectId) : undefined;
    return s.projects.find((p) => p.id === s.activeScope && !isUnbound(p.id));
  });
  const activeScope = useUI((s) => s.activeScope);
  const group = useUI((s) => (project?.groupId ? s.projectGroups.find((g) => g.id === project.groupId) : undefined));
  const { data: bots } = useBots();
  const isBotSession =
    !!session &&
    (!!session.botId ||
      ((bots as Array<{ sessionId?: string }> | undefined) || []).some((b) => b.sessionId === session.id));
  // An unbound session belongs under Home unless it is a bot's own conversation.
  const isHome = !project && (session ? !inProject && !isBotSession : isUnbound(activeScope));

  return useMemo(
    () => ({
      session,
      project,
      gitPath: session?.cwd || project?.path || "",
      segments: contextBreadcrumb({
        session: session ?? null,
        project: project ?? (isHome ? { name: "Home", path: "" } : null),
        group: group ?? null,
        tabTitle,
      }),
    }),
    [session, project, group, isHome, tabTitle]
  );
}
