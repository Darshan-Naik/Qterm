import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { DiffFileTree, type DiffFile } from "@/features/diff";
import { fuzzyFilter } from "@/lib/fuzzy";

/** The review's file list with a search box; Enter jumps to the first match. */
export function ReviewFileSidebar({
  files,
  activePath,
  viewedCount,
  isViewed,
  onJump,
}: {
  files: DiffFile[];
  activePath: string | null;
  viewedCount: number;
  isViewed: (file: DiffFile) => boolean;
  onJump: (path: string) => void;
}) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => fuzzyFilter(query, files, (f) => f.path), [query, files]);
  return (
    <div className="flex w-56 shrink-0 flex-col border-r border-border/60">
      <div className="px-2 pb-1 pt-2">
        <div className="flex h-7 items-center gap-1.5 rounded-md bg-secondary/70 px-2">
          <Search className="size-3 shrink-0 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && shown[0]) onJump(shown[0].path);
              if (e.key === "Escape" && query) {
                e.preventDefault();
                e.stopPropagation();
                setQuery("");
              }
            }}
            placeholder="Search files"
            aria-label="Search changed files"
            className="min-w-0 flex-1 bg-transparent text-[12px] outline-none placeholder:text-muted-foreground"
          />
        </div>
      </div>
      <p className="px-3 py-1 text-[11px] text-muted-foreground">
        {files.length} file{files.length === 1 ? "" : "s"}
        {files.length > 0 ? ` · ${viewedCount} viewed` : ""}
      </p>
      {shown.length === 0 && query ? (
        <p className="px-3 py-2 text-[12px] text-muted-foreground">No matching files</p>
      ) : (
        <DiffFileTree files={shown} activePath={activePath} onJump={onJump} isViewed={isViewed} className="flex-1" />
      )}
    </div>
  );
}
