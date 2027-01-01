import { useEffect, useRef } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { CircleCheck } from "lucide-react";
import { FileIcon } from "@/features/files/FileIcon";
import { isTouch } from "@/lib/narrow";
import { cn } from "@/lib/utils";
import { NoteCount } from "./NoteCount";
import type { DiffFile } from "./parseDiff";

const DIFF_TREE_ROW_HEIGHT = isTouch() ? 40 : 26;

export function DiffFileTree({
  files,
  activePath,
  onJump,
  isViewed,
  noteCounts,
  noteNoun,
  className,
}: {
  files: DiffFile[];
  activePath?: string | null;
  onJump: (path: string) => void;
  /** Viewed files read quieter and carry a tick. */
  isViewed?: (file: DiffFile) => boolean;
  /** Notes waiting on each file, by path. */
  noteCounts?: ReadonlyMap<string, number>;
  /** What is counted, when it isn't notes. */
  noteNoun?: string;
  className?: string;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: files.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => DIFF_TREE_ROW_HEIGHT,
    overscan: 20,
  });

  useEffect(() => {
    if (!activePath) return;
    const idx = files.findIndex((f) => f.path === activePath);
    if (idx >= 0) virtualizer.scrollToIndex(idx, { align: "auto" });
  }, [activePath, files, virtualizer]);

  return (
    <div ref={scrollRef} role="list" className={cn("min-h-0 overflow-y-auto py-1 text-xs", className)}>
      <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((vItem) => {
          const file = files[vItem.index];
          if (!file) return null;
          const name = file.path.split("/").pop() || file.path;
          const viewed = isViewed?.(file) ?? false;
          return (
            <div
              key={file.path}
              role="listitem"
              className="absolute left-0 top-0 w-full"
              style={{ transform: `translateY(${vItem.start}px)`, height: DIFF_TREE_ROW_HEIGHT }}
            >
              <button
                type="button"
                title={file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
                className={cn(
                  "flex h-full w-full cursor-pointer items-center gap-1.5 px-2.5 text-left hover:bg-hover",
                  activePath === file.path && "bg-accent text-accent-foreground"
                )}
                onClick={() => onJump(file.path)}
              >
                <FileIcon path={file.path} />
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate",
                    file.status === "deleted" && "line-through decoration-muted-foreground/60",
                    viewed && "text-muted-foreground"
                  )}
                >
                  {name}
                </span>
                <NoteCount count={noteCounts?.get(file.path) ?? 0} noun={noteNoun} />
                {viewed ? <CircleCheck className="size-3 shrink-0 text-primary" aria-label="Viewed" /> : null}
                {file.additions > 0 ? (
                  <span className="shrink-0 text-meta tabular-nums text-git-added">
                    +{file.additions}
                  </span>
                ) : null}
                {file.deletions > 0 ? (
                  <span className="shrink-0 text-meta tabular-nums text-git-deleted">
                    −{file.deletions}
                  </span>
                ) : null}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
