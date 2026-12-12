import { CircleCheck } from "lucide-react";
import { getFileIcon } from "@/features/files/fileIcons";
import { cn } from "@/lib/utils";
import type { DiffFile } from "./parseDiff";

export function DiffFileTree({
  files,
  activePath,
  onJump,
  isViewed,
  className,
}: {
  files: DiffFile[];
  activePath?: string | null;
  onJump: (path: string) => void;
  /** Viewed files read quieter and carry a tick. */
  isViewed?: (file: DiffFile) => boolean;
  className?: string;
}) {
  return (
    <ul className={cn("min-h-0 overflow-y-auto py-1 text-[12px]", className)}>
      {files.map((file) => {
        const name = file.path.split("/").pop() || file.path;
        const { Icon, className: iconClass } = getFileIcon(file.path);
        const viewed = isViewed?.(file) ?? false;
        return (
          <li key={file.path}>
            <button
              type="button"
              title={file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
              className={cn(
                "flex w-full items-center gap-1.5 px-2.5 py-1 text-left hover:bg-accent/60",
                activePath === file.path && "bg-accent text-accent-foreground"
              )}
              onClick={() => onJump(file.path)}
            >
              <Icon className={cn("size-3.5 shrink-0", iconClass)} />
              <span
                className={cn(
                  "min-w-0 flex-1 truncate",
                  file.status === "deleted" && "line-through decoration-muted-foreground/60",
                  viewed && "text-muted-foreground"
                )}
              >
                {name}
              </span>
              {viewed ? <CircleCheck className="size-3 shrink-0 text-primary" aria-label="Viewed" /> : null}
              {file.additions > 0 ? (
                <span className="shrink-0 text-[10.5px] tabular-nums text-emerald-500">
                  +{file.additions}
                </span>
              ) : null}
              {file.deletions > 0 ? (
                <span className="shrink-0 text-[10.5px] tabular-nums text-rose-500">
                  −{file.deletions}
                </span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
