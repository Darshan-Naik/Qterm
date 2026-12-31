import { inkOf } from "@/lib/projectColors";
import { cn } from "@/lib/utils";

export type ProjectLineInfo = {
  /** "project" or "project · worktree". */
  label: string;
  /** Project accent; Home has none. */
  color?: string;
};

/** Which project (and worktree) a row in a cross-project list belongs to. */
export function SessionProjectLine({ line, className }: { line: ProjectLineInfo; className?: string }) {
  return (
    <span
      className={cn("block min-w-0 truncate text-meta font-normal leading-4 opacity-80", className)}
      style={line.color ? { color: inkOf(line.color) } : undefined}
    >
      {line.label}
    </span>
  );
}
