import { useDeferredValue, useMemo, useRef, type ReactNode } from "react";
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
import { ProjectDot } from "@/components/project";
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
import { checkoutFolder, splitCheckoutId } from "@/lib/checkout";
import { createPathIndex } from "@/lib/fuzzy";
import { parseFileTab } from "@/lib/panelTabs";
import { cn } from "@/lib/utils";
import { useUI } from "@/store/ui";
import { asSnapshot, asStatus } from "@/features/git/types";
import { useGitSnapshot, useGitStatus } from "@/queries";
import { useProjectFiles, useTextSearch } from "@/features/palette/quickOpenData";
import { parseGlobs } from "@/features/palette/fuzzy";
import { closeFilesPanel, openFileViewer } from "./open";
import { FileTree, type FileTreeHandle } from "./FileTree";
import { FilesSearchResults } from "./FilesSearchResults";
import { useFilesSearch } from "./filesSearchState";

const MAX_FILE_HITS = 50;

export function FilesPanel({
  embedded = false,
  checkout,
}: {
  embedded?: boolean;
  /** Whose files (lib/checkout). */
  checkout: string;
}) {
  const { projectId, worktree } = splitCheckoutId(checkout);
  const project = useUI((s) => s.projects.find((p) => p.id === projectId) ?? null);
  const folder = useUI((s) => checkoutFolder(checkout, s.projects));
  // The file in front, when it belongs to this checkout.
  const openPath = useUI((s) => {
    const file = parseFileTab(s.focusedSessionId);
    return file && file.projectId === projectId && (file.repoPath || "") === worktree ? file.path : null;
  });
  const treeRef = useRef<FileTreeHandle>(null);
  const [search, updateSearch] = useFilesSearch(checkout);
  const { query: filter, caseSensitive, wholeWord, viewMode, filtersOpen, collapsed } = search;
  const setFilter = (query: string) => updateSearch({ query });

  const query = filter.trim();
  const deferredQuery = useDeferredValue(query);
  const hasQuery = query.length > 0;
  const include = useMemo(() => parseGlobs(search.include), [search.include]);
  const exclude = useMemo(() => parseGlobs(search.exclude), [search.exclude]);
  const filtering = include.length > 0 || exclude.length > 0;
  const narrowed = caseSensitive || wholeWord || filtering;

  const { files } = useProjectFiles(checkout, hasQuery);
  const { data: gitStatusData } = useGitStatus(folder || undefined);
  const gitStatus = asStatus(gitStatusData);
  const { data: gitSnapData } = useGitSnapshot(
    folder || undefined,
    Boolean(folder && gitStatus?.isRepo !== false),
  );
  const modifiedPaths = useMemo(() => {
    const snap = asSnapshot(gitSnapData);
    const out = new Set<string>();
    if (!snap?.isRepo || snap.files.length === 0) return out;
    // Git names files from the repo's root; the project may be a folder in it.
    const root = `${snap.path.replace(/\/+$/, "")}/`;
    const own = `${folder}/`;
    const prefix = own.startsWith(root) ? own.slice(root.length) : "";
    for (const file of snap.files) {
      if (!file.path.startsWith(prefix)) continue;
      const norm = file.path.slice(prefix.length);
      if (!norm) continue;
      out.add(norm);
      let slash = norm.lastIndexOf("/");
      while (slash > 0) {
        out.add(norm.slice(0, slash));
        slash = norm.lastIndexOf("/", slash - 1);
      }
    }
    return out;
  }, [gitSnapData, folder]);
  const searchFiles = useMemo(() => createPathIndex(files, (p) => p), [files]);
  const fileHits = useMemo(
    () => (deferredQuery ? searchFiles(deferredQuery, MAX_FILE_HITS) : []),
    [deferredQuery, searchFiles],
  );

  const searchOptions = useMemo(
    () => ({ caseSensitive, wholeWord, include, exclude }),
    [caseSensitive, wholeWord, include, exclude],
  );
  const text = useTextSearch(checkout, query, searchOptions, hasQuery);

  const title = project?.name || "Files";
  const place = worktree ? gitStatus?.branch || worktree.split("/").pop() : "";
  const open = (path: string, opts?: { preview?: boolean; line?: number }) =>
    openFileViewer({
      projectId,
      repoPath: worktree || undefined,
      path,
      revealLine: opts?.line,
      revealToken: opts?.line ? Date.now() : undefined,
      preview: opts?.preview ?? true,
    });

  const toggleCollapsed = (path: string) => {
    const next = new Set(collapsed);
    if (!next.delete(path)) next.add(path);
    updateSearch({ collapsed: next });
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
        <span className="flex min-w-0 flex-1 items-center gap-1.5 px-1.5 text-[12px] font-medium">
          {project ? <ProjectDot color={project.color} /> : null}
          <span className="truncate">{title}</span>
          {place ? (
            <span title={worktree} className="flex min-w-0 items-center gap-1 font-normal text-muted-foreground">
              <FolderTree className="size-3 shrink-0" />
              <span className="truncate">{place}</span>
            </span>
          ) : null}
        </span>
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
              data-tool-search=""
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
                onToggle={() => updateSearch({ caseSensitive: !caseSensitive })}
              />
              <OptionItem
                icon={<WholeWord className="size-3.5" />}
                label="Match whole word"
                checked={wholeWord}
                onToggle={() => updateSearch({ wholeWord: !wholeWord })}
              />
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-[10px] uppercase tracking-wide">View as</DropdownMenuLabel>
              <OptionItem
                icon={<LayoutList className="size-3.5" />}
                label="List"
                checked={viewMode === "list"}
                onToggle={() => updateSearch({ viewMode: "list" })}
              />
              <OptionItem
                icon={<FolderTree className="size-3.5" />}
                label="Tree"
                checked={viewMode === "tree"}
                onToggle={() => updateSearch({ viewMode: "tree" })}
              />
              <DropdownMenuSeparator />
              <OptionItem
                icon={<Filter className="size-3.5" />}
                label="File filters"
                hint={filtering && !filtersOpen ? "on" : undefined}
                checked={filtersOpen}
                onToggle={() => updateSearch({ filtersOpen: !filtersOpen })}
              />
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {filtersOpen ? (
          <>
            <input
              type="text"
              aria-label="Files to include"
              value={search.include}
              onChange={(e) => updateSearch({ include: e.target.value })}
              placeholder="Include, e.g. *.ts, src/**"
              spellCheck={false}
              className="h-6 rounded-md border border-border/50 bg-background/30 px-2 font-mono text-[11px] outline-none placeholder:font-sans placeholder:text-muted-foreground/60 focus-visible:ring-1 focus-visible:ring-ring/50"
            />
            <input
              type="text"
              aria-label="Files to exclude"
              value={search.exclude}
              onChange={(e) => updateSearch({ exclude: e.target.value })}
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
          matches={text.matches}
          loading={text.loading}
          tooShort={text.tooShort}
          viewMode={viewMode}
          collapsed={collapsed}
          onTogglePath={toggleCollapsed}
          onOpenFile={(path) => open(path)}
          onOpenMatch={(path, line) => open(path, { line })}
        />
      ) : (
        <FileTree
          key={checkout}
          handleRef={treeRef}
          checkout={checkout}
          selectedPath={openPath}
          modifiedPaths={modifiedPaths}
          filter=""
          onOpenFile={open}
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
