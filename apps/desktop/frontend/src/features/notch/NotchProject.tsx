import { cn } from "@/lib/utils";

/** A project's name with its colour. */
export function NotchProject({ name, color, className }: { name?: string; color?: string; className?: string }) {
  if (!name) return null;
  return (
    <span className={cn("flex min-w-0 items-center gap-1 text-[10.5px]", className)}>
      {color ? <span className="size-1.5 shrink-0 rounded-full" style={{ background: color }} /> : null}
      <span className="truncate">{name}</span>
    </span>
  );
}
