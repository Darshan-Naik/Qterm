import { cn } from "@/lib/utils";

/** Lines added and removed; a side with none is left out. */
export function DiffCounts({
  additions,
  deletions,
  className,
}: {
  additions: number;
  deletions: number;
  className?: string;
}) {
  if (additions === 0 && deletions === 0) return null;
  return (
    <span className={cn("flex shrink-0 gap-1 text-meta tabular-nums", className)}>
      {additions > 0 ? <span className="text-status-success">+{additions}</span> : null}
      {deletions > 0 ? <span className="text-status-error">−{deletions}</span> : null}
    </span>
  );
}
