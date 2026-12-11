import { FolderTree } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** Quiet worktree bucket header in the project rail. */
export function WorktreeGroup({
  label,
  path,
  className,
}: {
  label: string;
  path: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "ml-4 mt-1.5 flex min-w-0 items-center gap-1.5 px-2.5 py-1 text-[11px] leading-none text-muted-foreground",
        className
      )}
    >
      <FolderTree className="size-3 shrink-0 opacity-70" aria-hidden />
      <WithTooltip label={path} side="right">
        <span className="min-w-0 truncate">{label}</span>
      </WithTooltip>
    </div>
  );
}
