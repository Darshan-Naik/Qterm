import { useMemo } from "react";
import { gitFolder } from "@/lib/checkout";
import { isUnbound } from "@/lib/sessions";
import { useUI, type ProjectInfo, type SessionInfo } from "@/store/ui";
import type { BotRowData } from "@/features/bots/types";
import { botOfTab } from "@/lib/botSpace";
import { contextBreadcrumb, type CrumbSegment } from "./breadcrumb";
import { useBotSpace } from "@/hooks/useBotSpace";
import { useTabTitle } from "@/hooks/useTabTitle";

export type WorkspacePlace = {
  session: SessionInfo | undefined;
  /** The bot whose space the tab in front is in. */
  bot: BotRowData | undefined;
  /** The project the window is in; none under Home or in a bot's own chat. */
  project: ProjectInfo | undefined;
  /** The checkout in front, where git works. */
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
  const folder = useUI((s) => (project ? gitFolder(s, project.id, s.focusedSessionId) : session?.cwd || ""));
  const activeScope = useUI((s) => s.activeScope);
  const group = useUI((s) => (project?.groupId ? s.projectGroups.find((g) => g.id === project.groupId) : undefined));
  const frontId = useUI((s) => s.focusedSessionId);
  const space = useBotSpace();
  const bot = useMemo(() => botOfTab(frontId, space), [frontId, space]);
  const ownChat = !!bot && frontId === bot.sessionId;
  // An unbound session belongs under Home unless it is in a bot's space.
  const isHome = !project && !bot && (session ? !inProject : isUnbound(activeScope));

  return useMemo(
    () => ({
      session,
      bot,
      project,
      gitPath: folder,
      segments: contextBreadcrumb({
        // A bot's own chat is the bot: its name is in the trail already.
        session: ownChat ? null : (session ?? null),
        bot: bot ?? null,
        folder,
        // Nor is a schedule or a file of a bot in the project that happens to be active.
        project: (bot && !session ? null : project) ?? (isHome ? { name: "Home", path: "" } : null),
        group: group ?? null,
        tabTitle,
      }),
    }),
    [session, bot, ownChat, project, folder, group, isHome, tabTitle]
  );
}
