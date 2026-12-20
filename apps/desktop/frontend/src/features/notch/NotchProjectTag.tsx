import { cn } from "@/lib/utils";

type NotchProjectTagProps = {
  project?: string;
  color?: string;
  className?: string;
};

/** A project name with its colour dot. */
export function NotchProjectTag({ project, color, className }: NotchProjectTagProps) {
  if (!project) return null;
  return (
    <span className={cn("flex min-w-0 items-center gap-1", className)}>
      {color ? <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: color }} /> : null}
      <span className="truncate">{project}</span>
    </span>
  );
}
