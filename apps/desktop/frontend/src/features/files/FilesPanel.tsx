import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FilePlus, FolderPlus, RefreshCw, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { WithTooltip } from "@/components/ui/tooltip";
import { useUI } from "@/store/ui";
import { FsSearchInFiles } from "../../../wailsjs/go/main/App";
import { closeFilesPanel, openFileViewer } from "./open";
import { FileTree, type FileTreeHandle } from "./FileTree";
import { FilesSearchResults } from "./FilesSearchResults";
import type { SearchMatch } from "./types";

export function FilesPanel({
  embedded = false,
  projectIdOverride,
}: {
  embedded?: boolean;
  projectIdOverride?: string | null;
}) {
  const filesPanel = useUI((s) => s.filesPanel);
  const projectId = filesPanel?.projectId || projectIdOverride || null;
  const project = useUI((s) =>
    projectId ? s.projects.find((p) => p.id === projectId) ?? null : null
  );
  // The file open in the editor, when it belongs to this project.
  const openPath = useUI((s) => {
    const o = s.editorOverlay;
    return o?.kind === "file" && o.projectId === projectId && !o.repoPath ? o.path : null;
  });
  const treeRef = useRef<FileTreeHandle>(null);
  const [filter, setFilter] = useState("");
  const [searchHits, setSearchHits] = useState<SearchMatch[]>([]);
  const [searching, setSearching] = useState(false);

  const title = useMemo(() => project?.name || "Files", [project?.name]);
  const contentSearch = filter.trim().length >= 2;

  useEffect(() => {
    if (!projectId || !contentSearch) {
      setSearchHits([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      void FsSearchInFiles(projectId, filter.trim(), {
        caseSensitive: false,
        wholeWord: false,
        include: [],
        exclude: [],
      })
        .then((hits) => {
          if (!cancelled) setSearchHits((hits as SearchMatch[]) || []);
        })
        .catch(() => {
          if (!cancelled) setSearchHits([]);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 160);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [projectId, filter, contentSearch]);

  if (!projectId) return null;

  // The tree is hidden while searching; bring it back before adding to it.
  const create = (kind: "file" | "dir") => {
    if (!contentSearch) {
      treeRef.current?.create(kind);
      return;
    }
    setFilter("");
    requestAnimationFrame(() => treeRef.current?.create(kind));
  };

  const iconButton = (label: string, onClick: () => void, icon: ReactNode) => (
    <WithTooltip label={label}>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="size-7 text-muted-foreground"
        aria-label={label}
        onClick={onClick}
      >
        {icon}
      </Button>
    </WithTooltip>
  );

  return (
    <aside
      className={
        embedded
          ? "flex h-full min-h-0 w-full flex-col bg-sidebar text-sidebar-foreground"
          : "flex h-full w-[260px] shrink-0 flex-col border-r border-border/60 bg-sidebar text-sidebar-foreground"
      }
    >
      <div className="flex shrink-0 items-center gap-0.5 px-2 py-1.5">
        <span className="min-w-0 flex-1 truncate px-1.5 text-[12px] font-medium">{title}</span>
        {iconButton("New file", () => create("file"), <FilePlus className="size-3.5" />)}
        {iconButton("New folder", () => create("dir"), <FolderPlus className="size-3.5" />)}
        {iconButton("Refresh", () => treeRef.current?.refresh(), <RefreshCw className="size-3.5" />)}
        {iconButton("Close", () => closeFilesPanel(), <X className="size-3.5" />)}
      </div>
      <div className="relative shrink-0 px-2 pb-1.5">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground/70" />
        <Input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape" && filter) {
              e.preventDefault();
              e.stopPropagation();
              setFilter("");
            }
          }}
          placeholder="Search files"
          className="h-7 border-border/50 bg-background/30 pl-8 text-[12px]"
        />
      </div>
      {contentSearch ? (
        <FilesSearchResults
          matches={searchHits}
          loading={searching}
          onOpen={(path, line) => openFileViewer({ projectId, path, revealLine: line, revealToken: Date.now() })}
        />
      ) : (
        <FileTree
          key={projectId}
          handleRef={treeRef}
          projectId={projectId}
          selectedPath={openPath}
          filter={filter}
          onOpenFile={(path) => openFileViewer({ projectId, path })}
        />
      )}
    </aside>
  );
}
