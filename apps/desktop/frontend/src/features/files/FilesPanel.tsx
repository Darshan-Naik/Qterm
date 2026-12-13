import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  CaseSensitive,
  Check,
  FilePlus,
  Filter,
  FolderPlus,
  FolderTree,
  LayoutList,
  RefreshCw,
  Search,
  SlidersHorizontal,
  WholeWord,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { WithTooltip } from "@/components/ui/tooltip";
import { createPathIndex } from "@/lib/fuzzy";
import type { SearchViewMode } from "@/lib/textSearchTree";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { asSnapshot, asStatus } from "@/features/git/types";
import { useGitSnapshot, useGitStatus } from "@/queries";
import { useProjectFiles } from "@/features/palette/quickOpenData";
import { parseGlobs } from "@/features/palette/fuzzy";
import { FsSearchInFiles } from "../../../wailsjs/go/main/App";
import { closeFilesPanel, openFileViewer } from "./open";
import { FileTree, type FileTreeHandle } from "./FileTree";
import { FilesSearchResults } from "./FilesSearchResults";
import type { SearchMatch } from "./types";

const MAX_FILE_HITS = 50;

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
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [viewMode, setViewMode] = useState<SearchViewMode>("list");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [includeRaw, setIncludeRaw] = useState("");
  const [excludeRaw, setExcludeRaw] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [searchHits, setSearchHits] = useState<SearchMatch[]>([]);
  const [searching, setSearching] = useState(false);

  const title = useMemo(() => project?.name || "Files", [project?.name]);
  const query = filter.trim();
  const deferredQuery = useDeferredValue(query);
  const hasQuery = query.length > 0;
  const contentSearch = query.length >= 2;
  const include = useMemo(() => parseGlobs(includeRaw), [includeRaw]);
  const exclude = useMemo(() => parseGlobs(excludeRaw), [excludeRaw]);
  const filtering = include.length > 0 || exclude.length > 0;
  const narrowed = caseSensitive || wholeWord || filtering;

  const { files } = useProjectFiles(projectId, hasQuery);
  const { data: gitStatusData } = useGitStatus(project?.path);
  const gitStatus = asStatus(gitStatusData);
  const { data: gitSnapData } = useGitSnapshot(
    project?.path,
    Boolean(project?.path && gitStatus?.isRepo !== false),
  );
  const modifiedPaths = useMemo(() => {
    const snap = asSnapshot(gitSnapData);
    const out = new Set<string>();
    if (!snap?.isRepo || snap.files.length === 0) return out;
    for (const file of snap.files) {
      const norm = file.path.replace(/^\/+|\/+$/g, "");
      if (!norm) continue;
      out.add(norm);
      let slash = norm.lastIndexOf("/");
      while (slash > 0) {
        out.add(norm.slice(0, slash));
        slash = norm.lastIndexOf("/", slash - 1);
      }
    }
    return out;
  }, [gitSnapData]);
  const searchFiles = useMemo(() => createPathIndex(files, (p) => p), [files]);
  const fileHits = useMemo(
    () => (deferredQuery ? searchFiles(deferredQuery, MAX_FILE_HITS) : []),
    [deferredQuery, searchFiles],
  );

  useEffect(() => {
    if (!projectId || !contentSearch) {
      setSearchHits([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      void FsSearchInFiles(projectId, query, {
        caseSensitive,
        wholeWord,
        include,
        exclude,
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
  }, [projectId, query, contentSearch, caseSensitive, wholeWord, include, exclude]);

  if (!projectId) return null;

  const toggleCollapsed = (path: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  // The tree is hidden while searching; bring it back before adding to it.
  const create = (kind: "file" | "dir") => {
    if (!hasQuery) {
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

      <div className="flex shrink-0 flex-col gap-1.5 border-b border-border/50 px-2 pb-1.5">
        <div className="flex items-center gap-1">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-2 top-1/2 size-3 -translate-y-1/2 text-muted-foreground/70" />
            <input
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  if (filter) setFilter("");
                  else e.currentTarget.blur();
                }
              }}
              placeholder="Search files and contents…"
              className="h-7 w-full rounded-md border border-border/50 bg-background/30 pl-7 pr-6 text-[12px] outline-none placeholder:text-muted-foreground/70 focus-visible:ring-1 focus-visible:ring-ring/50"
            />
            {filter ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setFilter("")}
                className="absolute right-1 top-1/2 flex size-5 -translate-y-1/2 items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <X className="size-3" />
              </button>
            ) : null}
          </div>

          <DropdownMenu>
            <WithTooltip label="Search options">
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Search options"
                  className={cn(
                    "relative flex size-7 shrink-0 items-center justify-center rounded-md border text-muted-foreground transition-colors",
                    narrowed
                      ? "border-primary/50 bg-primary/15 text-foreground"
                      : "border-transparent hover:bg-accent hover:text-foreground",
                  )}
                >
                  <SlidersHorizontal className="size-3.5" />
                  {narrowed ? (
                    <span className="pointer-events-none absolute right-0.5 top-0.5 size-1.5 rounded-full bg-primary" />
                  ) : null}
                </button>
              </DropdownMenuTrigger>
            </WithTooltip>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuLabel className="text-[10px] uppercase tracking-wide">Match</DropdownMenuLabel>
              <OptionItem
                icon={<CaseSensitive className="size-3.5" />}
                label="Match case"
                checked={caseSensitive}
                onToggle={() => setCaseSensitive((v) => !v)}
              />
              <OptionItem
                icon={<WholeWord className="size-3.5" />}
                label="Match whole word"
                checked={wholeWord}
                onToggle={() => setWholeWord((v) => !v)}
              />
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-[10px] uppercase tracking-wide">View as</DropdownMenuLabel>
              <OptionItem
                icon={<LayoutList className="size-3.5" />}
                label="List"
                checked={viewMode === "list"}
                onToggle={() => setViewMode("list")}
              />
              <OptionItem
                icon={<FolderTree className="size-3.5" />}
                label="Tree"
                checked={viewMode === "tree"}
                onToggle={() => setViewMode("tree")}
              />
              <DropdownMenuSeparator />
              <OptionItem
                icon={<Filter className="size-3.5" />}
                label="File filters"
                hint={filtering && !filtersOpen ? "on" : undefined}
                checked={filtersOpen}
                onToggle={() => setFiltersOpen((v) => !v)}
              />
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {filtersOpen ? (
          <>
            <input
              type="text"
              aria-label="Files to include"
              value={includeRaw}
              onChange={(e) => setIncludeRaw(e.target.value)}
              placeholder="Include, e.g. *.ts, src/**"
              spellCheck={false}
              className="h-6 rounded-md border border-border/50 bg-background/30 px-2 font-mono text-[11px] outline-none placeholder:font-sans placeholder:text-muted-foreground/60 focus-visible:ring-1 focus-visible:ring-ring/50"
            />
            <input
              type="text"
              aria-label="Files to exclude"
              value={excludeRaw}
              onChange={(e) => setExcludeRaw(e.target.value)}
              placeholder="Exclude, e.g. **/*.test.ts"
              spellCheck={false}
              className="h-6 rounded-md border border-border/50 bg-background/30 px-2 font-mono text-[11px] outline-none placeholder:font-sans placeholder:text-muted-foreground/60 focus-visible:ring-1 focus-visible:ring-ring/50"
            />
          </>
        ) : null}
      </div>

      {hasQuery ? (
        <FilesSearchResults
          query={query}
          caseSensitive={caseSensitive}
          files={fileHits}
          matches={searchHits}
          loading={searching}
          tooShort={!contentSearch}
          viewMode={viewMode}
          collapsed={collapsed}
          onTogglePath={toggleCollapsed}
          onOpenFile={(path) => openFileViewer({ projectId, path, preview: true })}
          onOpenMatch={(path, line) =>
            openFileViewer({ projectId, path, revealLine: line, revealToken: Date.now() })
          }
        />
      ) : (
        <FileTree
          key={projectId}
          handleRef={treeRef}
          projectId={projectId}
          selectedPath={openPath}
          modifiedPaths={modifiedPaths}
          filter=""
          onOpenFile={(path, opts) =>
            openFileViewer({ projectId, path, preview: opts?.preview ?? true })
          }
        />
      )}
    </aside>
  );
}

function OptionItem({
  icon,
  label,
  hint,
  checked,
  onToggle,
}: {
  icon: ReactNode;
  label: string;
  hint?: string;
  checked: boolean;
  onToggle: () => void;
}) {
  return (
    <DropdownMenuItem
      onSelect={(e) => {
        e.preventDefault();
        onToggle();
      }}
      className="text-xs"
    >
      {icon}
      <span className="flex-1">{label}</span>
      {hint ? <span className="text-[10px] text-primary">{hint}</span> : null}
      <Check className={cn("size-3.5 shrink-0", checked ? "opacity-100" : "opacity-0")} />
    </DropdownMenuItem>
  );
}
