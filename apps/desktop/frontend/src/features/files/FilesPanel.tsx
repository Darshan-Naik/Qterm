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

type DraftKind = "file" | "dir" | null;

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
  const [filter, setFilter] = useState("");
  const [reloadToken, setReloadToken] = useState(0);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftKind>(null);
  const [draftName, setDraftName] = useState("");
  const [draftError, setDraftError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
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

  const startDraft = (kind: Exclude<DraftKind, null>) => {
    setDraft(kind);
    setDraftName("");
    setDraftError(null);
  };

  const submitDraft = async () => {
    if (!draft || !draftName.trim()) {
      setDraft(null);
      return;
    }
    setBusy(true);
    setDraftError(null);
    try {
      const fn = draft === "file" ? FsCreateFile : FsCreateDir;
      const result = await fn(projectId, "", draftName.trim());
      if (result?.ok) {
        const created = result.path || draftName.trim();
        setDraft(null);
        setDraftName("");
        setReloadToken((n) => n + 1);
        if (draft === "file") {
          setSelectedPath(created);
          openFileViewer({ projectId, path: created });
        }
      } else {
        setDraftError(result?.error || "Could not create");
      }
    } catch (e) {
      setDraftError(String((e as { message?: string })?.message || e || "Could not create"));
    } finally {
      setBusy(false);
    }
  };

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
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7 text-muted-foreground"
          disabled={busy}
          title="New file"
          onClick={() => startDraft("file")}
        >
          <FilePlus className="size-3.5" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7 text-muted-foreground"
          disabled={busy}
          title="New folder"
          onClick={() => startDraft("dir")}
        >
          <FolderPlus className="size-3.5" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7 text-muted-foreground"
          title="Refresh"
          onClick={() => setReloadToken((n) => n + 1)}
        >
          <RefreshCw className="size-3.5" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7 text-muted-foreground"
          title="Close"
          onClick={() => closeFilesPanel()}
        >
          <X className="size-3.5" />
        </Button>
      </div>
      <div className="relative shrink-0 px-2 pb-1.5">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground/70" />
        <Input
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Search"
          className="h-7 border-border/50 bg-background/30 pl-8 text-[12px]"
        />
      </div>
      {draft ? (
        <div className="shrink-0 space-y-1 px-2 pb-2">
          <Input
            autoFocus
            value={draftName}
            disabled={busy}
            onChange={(e) => setDraftName(e.target.value)}
            placeholder={draft === "file" ? "file name" : "folder name"}
            className="h-7 border-border/50 bg-background/30 text-[12px]"
            onKeyDown={(e) => {
              if (e.key === "Enter") void submitDraft();
              if (e.key === "Escape") setDraft(null);
            }}
            onBlur={() => {
              if (!draftName.trim() && !busy) setDraft(null);
            }}
          />
          {draftError ? <p className="px-1 text-[11px] text-destructive">{draftError}</p> : null}
        </div>
      ) : null}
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
