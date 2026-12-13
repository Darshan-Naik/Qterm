import { PROJECT_COLOR_TICK_PX } from "./treeGeometry";

/** The one project-color mark. Worktree rows use the same tick. */
export function ProjectColorTick({ color }: { color: string }) {
  return (
    <span
      aria-hidden
      className="h-2.5 rounded-full"
      style={{ width: PROJECT_COLOR_TICK_PX, backgroundColor: color }}
    />
  );
}
