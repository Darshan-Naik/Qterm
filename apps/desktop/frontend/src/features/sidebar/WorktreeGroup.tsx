import { FolderTree } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** Quiet worktree bucket header in the project rail. */
export function WorktreeGroup({
  label,
  path,
  accent,
  className,
}: {
  label: string;
  path: string;
  /** Parent project color. Worktrees do not pick their own. */
  accent?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex min-w-0 items-center gap-1.5 py-0.5 pl-1 pr-1 text-[11px] leading-none text-muted-foreground",
        className
      )}
    >
      {accent ? (
        <span
          aria-hidden
          className="h-2.5 w-0.5 shrink-0 rounded-full"
          style={{ backgroundColor: accent }}
        />
      ) : null}
      <FolderTree className="size-3 shrink-0 opacity-70" aria-hidden />
      <WithTooltip label={path} side="right">
        <span className="min-w-0 truncate">{label}</span>
      </WithTooltip>
    </div>
  );
}
