import { memo, useMemo, useRef, useState, type RefObject } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ChevronRight, CircleCheck, List, ListTree, Search, X } from "lucide-react";
import { WithTooltip } from "@/components/ui/tooltip";
import { DiffFileTree, NoteCount, type DiffFile } from "@/features/diff";
import { FileIcon } from "@/features/files/FileIcon";
import { FolderIcon } from "@/features/files/FolderIcon";
import { buildFileTree, compactTree, flattenTree } from "@/features/git/fileTree";
import { readDevice, writeDevice } from "@/lib/deviceStore";
import { fuzzyFilter } from "@/lib/fuzzy";
import { cn } from "@/lib/utils";

type ReviewSidebarMode = "list" | "tree";

const VIEW_MODE_KEY = "qterm.reviewFilesViewMode";
const TREE_ROW_HEIGHT = 26;

function loadViewMode(): ReviewSidebarMode {
  return readDevice(VIEW_MODE_KEY) === "tree" ? "tree" : "list";
}

function saveViewMode(mode: ReviewSidebarMode) {
  writeDevice(VIEW_MODE_KEY, mode);
}

/** The review's file list with search and list/tree view toggle; Enter jumps to the first match. */
export const ReviewFileSidebar = memo(function ReviewFileSidebar({
  files,
  activePath,
  viewedCount,
  isViewed,
  noteCounts,
  noteNoun,
  onJump,
  searchRef,
  className,
}: {
  files: DiffFile[];
  activePath: string | null;
  viewedCount: number;
  isViewed: (file: DiffFile) => boolean;
  /** Notes waiting on each file, by path. */
  noteCounts?: ReadonlyMap<string, number>;
  /** What is counted, when it isn't notes. */
  noteNoun?: string;
  onJump: (path: string) => void;
  searchRef?: RefObject<HTMLInputElement | null>;
  className?: string;
}) {
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<ReviewSidebarMode>(loadViewMode);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const treeScrollRef = useRef<HTMLDivElement>(null);

  const shown = useMemo(() => fuzzyFilter(query, files, (f) => f.path), [query, files]);

  const treeRows = useMemo(
    () => (mode === "tree" ? flattenTree(compactTree(buildFileTree(shown)), collapsed) : []),
    [mode, shown, collapsed],
  );

  const treeVirtualizer = useVirtualizer({
    count: treeRows.length,
    getScrollElement: () => treeScrollRef.current,
    estimateSize: () => TREE_ROW_HEIGHT,
    overscan: 20,
  });

  const toggleMode = () => {
    const next: ReviewSidebarMode = mode === "tree" ? "list" : "tree";
    setMode(next);
    saveViewMode(next);
  };

  const toggleFolder = (folderPath: string) => {
    setCollapsed((cur) => {
      const next = new Set(cur);
      if (next.has(folderPath)) next.delete(folderPath);
      else next.add(folderPath);
      return next;
    });
  };

  return (
    <div className={cn("flex w-56 shrink-0 flex-col border-r border-border/60", className)}>
      <div className="flex items-center gap-1 px-2 pb-1 pt-2">
        <div className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md bg-secondary/70 px-2">
          <Search className="size-3 shrink-0 text-muted-foreground" />
          <input
            ref={searchRef}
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
            placeholder="Search changed files"
            aria-label="Search changed files"
            className="min-w-0 flex-1 bg-transparent text-[12px] outline-none placeholder:text-muted-foreground"
          />
          {query ? (
            <button
              type="button"
              aria-label="Clear file search"
              onClick={() => setQuery("")}
              className="flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground"
            >
              <X className="size-3" />
            </button>
          ) : null}
        </div>
        <WithTooltip label={mode === "tree" ? "Show as list" : "Show as tree"}>
          <button
            type="button"
            aria-label={mode === "tree" ? "Show as list" : "Show as tree"}
            aria-pressed={mode === "tree"}
            onClick={toggleMode}
            className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          >
            {mode === "tree" ? <List className="size-3.5" /> : <ListTree className="size-3.5" />}
          </button>
        </WithTooltip>
      </div>
      <p className="px-3 py-1 text-[11px] text-muted-foreground">
        {query ? `${shown.length} of ` : ""}
        {files.length} file{files.length === 1 ? "" : "s"}
        {files.length > 0 ? ` · ${viewedCount} viewed` : ""}
      </p>
      {shown.length === 0 && query ? (
        <p className="px-3 py-2 text-[12px] text-muted-foreground">No matching files</p>
      ) : mode === "list" ? (
        <DiffFileTree
          files={shown}
          activePath={activePath}
          onJump={onJump}
          isViewed={isViewed}
          noteCounts={noteCounts}
          noteNoun={noteNoun}
          className="flex-1"
        />
      ) : (
        <div
          ref={treeScrollRef}
          role="tree"
          aria-label="Changed files"
          className="min-h-0 flex-1 overflow-y-auto py-1 text-[12px]"
        >
          <div className="relative w-full" style={{ height: treeVirtualizer.getTotalSize() }}>
            {treeVirtualizer.getVirtualItems().map((vItem) => {
              const row = treeRows[vItem.index];
              if (!row) return null;
              const { node, depth } = row;
              if (node.kind === "dir") {
                const open = !collapsed.has(node.path);
                return (
                  <div
                    key={`dir:${node.path}`}
                    role="treeitem"
                    aria-expanded={open}
                    className="absolute left-0 top-0 w-full"
                    style={{
                      transform: `translateY(${vItem.start}px)`,
                      height: TREE_ROW_HEIGHT,
                    }}
                  >
                    <button
                      type="button"
                      title={node.path}
                      onClick={() => toggleFolder(node.path)}
                      style={{ paddingLeft: 8 + depth * 12 }}
                      className="flex h-full w-full cursor-pointer items-center gap-1 pr-2.5 text-left text-muted-foreground hover:bg-accent/50 hover:text-foreground"
                    >
                      <ChevronRight
                        className={cn(
                          "size-3 shrink-0 transition-transform",
                          open && "rotate-90",
                        )}
                      />
                      <FolderIcon path={node.path} open={open} />
                      <span className="min-w-0 flex-1 truncate">{node.name}</span>
                      <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground/70">
                        {node.files.length}
                      </span>
                    </button>
                  </div>
                );
              }
              const { file } = node;
              const viewed = isViewed(file);
              return (
                <div
                  key={`file:${file.path}`}
                  role="treeitem"
                  aria-selected={activePath === file.path}
                  className="absolute left-0 top-0 w-full"
                  style={{
                    transform: `translateY(${vItem.start}px)`,
                    height: TREE_ROW_HEIGHT,
                  }}
                >
                  <button
                    type="button"
                    title={file.oldPath ? `${file.oldPath} → ${file.path}` : file.path}
                    onClick={() => onJump(file.path)}
                    style={{ paddingLeft: 20 + depth * 12 }}
                    className={cn(
                      "flex h-full w-full cursor-pointer items-center gap-1.5 pr-2.5 text-left hover:bg-accent/60",
                      activePath === file.path && "bg-accent text-accent-foreground",
                    )}
                  >
                    <FileIcon path={file.path} />
                    <span
                      className={cn(
                        "min-w-0 flex-1 truncate",
                        file.status === "deleted" &&
                          "line-through decoration-muted-foreground/60",
                        viewed && "text-muted-foreground",
                      )}
                    >
                      {node.name}
                    </span>
                    <NoteCount count={noteCounts?.get(file.path) ?? 0} noun={noteNoun} />
                    {viewed ? (
                      <CircleCheck
                        className="size-3 shrink-0 text-primary"
                        aria-label="Viewed"
                      />
                    ) : null}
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
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
});
