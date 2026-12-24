import { projectAccent } from "@/lib/projectColors";
import { cn } from "@/lib/utils";

/** A project's colour beside its name, wherever it shows outside its own block. */
export function ProjectDot({ color, className }: { color?: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-block size-1.5 shrink-0 rounded-full", className)}
      style={{ backgroundColor: projectAccent(color) }}
    />
  );
}
