import { ChevronRight, GitBranch, Home } from "lucide-react";
import { ProjectDot } from "@/components/project";
import { LiveBotFace } from "@/features/bots/LiveBotFace";
import { isMachineHome } from "@/lib/machineNames";
import { cn } from "@/lib/utils";
import type { CrumbSegment } from "./breadcrumb";
import { CrumbBots } from "./CrumbBots";
import { CrumbMenu } from "./CrumbMenu";
import { CrumbProjects } from "./CrumbProjects";
import { CrumbSessions } from "./CrumbSessions";
import { CrumbWorktrees } from "./CrumbWorktrees";
import type { WorkspacePlace } from "./useWorkspacePlace";

const HINT: Record<CrumbSegment["kind"], string> = {
  bot: "Switch bot",
  group: "Switch project",
  project: "Switch project",
  worktree: "Switch worktree",
  session: "Switch session",
};

/** Where the window is, each part a menu of what else there is in its place. */
export function ContextBreadcrumb({ place, className }: { place: WorkspacePlace; className?: string }) {
  const { bot, project, gitPath, segments } = place;
  if (segments.length === 0) {
    return <span className={cn("truncate text-sm text-muted-foreground", className)}>No project selected</span>;
  }

  const listFor = (kind: CrumbSegment["kind"], query: string, close: () => void) => {
    if (kind === "bot") return bot ? <CrumbBots query={query} currentId={bot.id} onPicked={close} /> : null;
    if (kind === "session") {
      return <CrumbSessions query={query} projectId={project?.id} bot={bot} onPicked={close} />;
    }
    if (kind === "worktree") {
      return project ? (
        <CrumbWorktrees query={query} project={project} currentPath={gitPath} onPicked={close} />
      ) : null;
    }
    return (
      <CrumbProjects
        query={query}
        groupId={kind === "group" ? project?.groupId : undefined}
        currentId={project?.id}
        onPicked={close}
      />
    );
  };

  const iconFor = (kind: CrumbSegment["kind"]) => {
    if (kind === "bot" && bot) return <LiveBotFace bot={bot} size={16} />;
    if (kind === "project") {
      if (!project || isMachineHome(project.id)) {
        return <Home aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />;
      }
      return <ProjectDot color={project.color} className="size-2.5 rounded-[3px]" />;
    }
    if (kind === "worktree") {
      return <GitBranch aria-hidden className="size-3 shrink-0 text-muted-foreground/80" />;
    }
    return null;
  };

  return (
    <nav
      aria-label="Breadcrumb"
      className={cn("flex min-w-0 max-w-full select-none items-center gap-0.5 text-sm", className)}
    >
      {segments.map(({ kind, label }, index) => {
        const current = index === segments.length - 1;
        return (
          <span
            key={kind}
            className={cn("flex min-w-0 items-center gap-0.5", current ? "shrink" : "[flex-shrink:2]")}
          >
            {index > 0 ? <ChevronRight aria-hidden className="size-3 shrink-0 text-muted-foreground/70" /> : null}
            <CrumbMenu label={label} hint={HINT[kind]} current={current} icon={iconFor(kind)}>
              {(query, close) => listFor(kind, query, close)}
            </CrumbMenu>
          </span>
        );
      })}
    </nav>
  );
}
