import { ProjectDot } from "@/components/project";
import { useUI } from "@/store/ui";
import type { BotRun } from "./runs";

/** The project a run is in, in its own colour: a worktree of it by its folder. */
export function BotRunPlace({ run }: { run: BotRun }) {
  const project = useUI((s) => s.projects.find((p) => p.id === run.projectId));
  if (!project) return null;
  const worktree = run.worktree?.replace(/\/+$/, "").split("/").pop();
  return (
    <span
      title={worktree ? `${project.name} · ${worktree}` : project.name}
      className="flex min-w-0 max-w-[40%] shrink-0 items-center gap-1 text-micro text-muted-foreground"
    >
      <ProjectDot color={project.color} />
      <span className="truncate">{worktree || project.name}</span>
    </span>
  );
}
