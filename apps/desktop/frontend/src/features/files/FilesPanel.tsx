import { useEffect, useMemo, useState } from "react";
import { FilePlus, FolderPlus, RefreshCw, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useUI } from "@/store/ui";
import { FsCreateDir, FsCreateFile, FsSearchInFiles } from "../../../wailsjs/go/main/App";
import { closeFilesPanel, openFileViewer } from "./open";
import { FileTree } from "./FileTree";
import { FilesSearchResults } from "./FilesSearchResults";
import type { SearchMatch } from "./types";

export function FilesPanel() {
  const filesPanel = useUI((s) => s.filesPanel);
  const project = useUI((s) =>
    filesPanel ? s.projects.find((p) => p.id === filesPanel.projectId) ?? null : null
  );
  const [filter, setFilter] = useState("");
  const [reloadToken, setReloadToken] = useState(0);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [searchHits, setSearchHits] = useState<SearchMatch[]>([]);
  const [searching, setSearching] = useState(false);

  const projectId = filesPanel?.projectId;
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

  const create = async (kind: "file" | "dir") => {
    const name = window.prompt(kind === "file" ? "New file name" : "New folder name");
    if (!name?.trim()) return;
    setBusy(true);
    try {
      const fn = kind === "file" ? FsCreateFile : FsCreateDir;
      const result = await fn(projectId, "", name.trim());
      if (result?.ok) setReloadToken((n) => n + 1);
      else if (result?.error) window.alert(result.error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="flex h-full w-[260px] shrink-0 flex-col border-r border-border/70 bg-sidebar text-sidebar-foreground">
      <div className="flex shrink-0 items-center gap-1 border-b border-border/70 px-2 py-1.5">
        <span className="min-w-0 flex-1 truncate px-1 text-[12px] font-medium">{title}</span>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7"
          disabled={busy}
          title="New file"
          onClick={() => void create("file")}
        >
          <FilePlus className="size-3.5" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7"
          disabled={busy}
          title="New folder"
          onClick={() => void create("dir")}
        >
          <FolderPlus className="size-3.5" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7"
          title="Refresh"
          onClick={() => setReloadToken((n) => n + 1)}
        >
          <RefreshCw className="size-3.5" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7"
          title="Close"
          onClick={() => closeFilesPanel()}
        >
          <X className="size-3.5" />
        </Button>
      </div>
      <div className="relative shrink-0 border-b border-border/70 px-2 py-1.5">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Search files"
          className="h-7 border-border/60 bg-background/40 pl-8 text-[12px]"
        />
      </div>
      {contentSearch ? (
        <FilesSearchResults
          matches={searchHits}
          loading={searching}
          onOpen={(path, line) => {
            setSelectedPath(path);
            openFileViewer({ projectId, path, revealLine: line });
          }}
        />
      ) : (
        <FileTree
          projectId={projectId}
          selectedPath={selectedPath}
          filter={filter}
          reloadToken={reloadToken}
          onSelectFile={(path) => {
            setSelectedPath(path);
            openFileViewer({ projectId, path });
          }}
        />
      )}
    </aside>
  );
}
