import { useMemo, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { MatchText } from "@/components/ui/match-text";
import { highlightQueryMatch } from "@/features/palette/TextResultRow";
import type { PathHit } from "@/lib/fuzzy";
import {
  buildSearchTree,
  flattenPathTree,
  flattenSearchTree,
  type SearchViewMode,
} from "@/lib/textSearchTree";
import { cn } from "@/lib/utils";
import { getFileIcon } from "./fileIcons";
import type { SearchMatch } from "./types";

const NAME_HITS_KEY = "name:";
const INDENT_PX = 12;

export function FilesSearchResults({
  query,
  caseSensitive,
  files,
  matches,
  loading,
  tooShort,
  viewMode,
  collapsed,
  onTogglePath,
  onOpenFile,
  onOpenMatch,
}: {
  query: string;
  caseSensitive: boolean;
  files: PathHit<string>[];
  matches: SearchMatch[];
  loading: boolean;
  tooShort: boolean;
  viewMode: SearchViewMode;
  collapsed: Set<string>;
  onTogglePath: (path: string) => void;
  onOpenFile: (path: string) => void;
  onOpenMatch: (path: string, line: number) => void;
}) {
  const [filesFolded, setFilesFolded] = useState(false);
  const [contentsFolded, setContentsFolded] = useState(false);

  const fileTreeRows = useMemo(
    () =>
      viewMode === "tree"
        ? flattenPathTree(
            buildSearchTree(files.map((hit) => ({ ...hit, path: hit.item }))),
            (path) => collapsed.has(`${NAME_HITS_KEY}${path}`),
          )
        : [],
    [viewMode, files, collapsed],
  );

  const matchTreeRows = useMemo(
    () => (viewMode === "tree" ? flattenSearchTree(buildSearchTree(matches), collapsed) : []),
    [viewMode, matches, collapsed],
  );

  const fileRows =
    files.length > 0 ? (
      <>
        <SectionLabel folded={filesFolded} onToggle={() => setFilesFolded((v) => !v)} count={files.length}>
          Files
        </SectionLabel>
        {filesFolded
          ? null
          : viewMode === "tree"
            ? fileTreeRows.map((row) =>
                row.kind === "folder" ? (
                  <TreeHeaderRow
                    key={`folder:${row.path}`}
                    kind="folder"
                    label={row.label}
                    depth={row.depth}
                    count={row.count}
                    collapsed={row.collapsed}
                    onClick={() => onTogglePath(`${NAME_HITS_KEY}${row.path}`)}
                  />
                ) : (
                  <SidebarFileRow
                    key={row.path}
                    path={row.path}
                    baseIndexes={row.item.baseIndexes}
                    hideDir
                    depth={row.depth}
                    onClick={() => onOpenFile(row.path)}
                  />
                ),
              )
            : files.map((hit) => (
                <SidebarFileRow
                  key={hit.item}
                  path={hit.item}
                  baseIndexes={hit.baseIndexes}
                  dirIndexes={hit.dirIndexes}
                  indexes={hit.indexes}
                  onClick={() => onOpenFile(hit.item)}
                />
              ))}
      </>
    ) : null;

  if (matches.length === 0) {
    if (fileRows) {
      return (
        <div className="min-h-0 flex-1 overflow-y-auto py-1">
          {fileRows}
          {loading ? (
            <p className="px-3 py-2 text-[11px] text-muted-foreground">Searching file contents…</p>
          ) : null}
        </div>
      );
    }
    return (
      <p className="px-3 py-4 text-center text-[11px] text-muted-foreground">
        {tooShort ? "Type at least 2 characters" : loading ? "Searching…" : "No matches"}
      </p>
    );
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto py-1">
      {fileRows}
      {fileRows ? (
        <SectionLabel
          folded={contentsFolded}
          onToggle={() => setContentsFolded((v) => !v)}
          count={matches.length}
        >
          In file contents
        </SectionLabel>
      ) : null}
      {fileRows && contentsFolded
        ? null
        : viewMode === "tree"
          ? matchTreeRows.map((row, i) => {
              if (row.kind === "folder" || row.kind === "file") {
                return (
                  <TreeHeaderRow
                    key={`${row.kind}:${row.path}`}
                    kind={row.kind}
                    path={row.path}
                    label={row.label}
                    depth={row.depth}
                    count={row.count}
                    collapsed={row.collapsed}
                    onClick={() => onTogglePath(row.path)}
                  />
                );
              }
              return (
                <button
                  key={`${row.path}:${row.line}:${row.match.column}:${i}`}
                  type="button"
                  style={{ paddingLeft: 10 + row.depth * INDENT_PX }}
                  className="flex w-full items-center gap-1.5 pr-2 py-1 text-left hover:bg-sidebar-accent/60"
                  onClick={() => onOpenMatch(row.path, row.line)}
                >
                  <span className="w-7 shrink-0 text-right font-mono text-[10px] tabular-nums text-muted-foreground/70">
                    {row.line}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-foreground/90">
                    {highlightQueryMatch(row.match.snippet.trim(), query, caseSensitive)}
                  </span>
                </button>
              );
            })
          : matches.map((m) => {
              const { Icon, className } = getFileIcon(m.path);
              return (
                <button
                  key={`${m.path}:${m.line}:${m.column}`}
                  type="button"
                  className="flex w-full items-start gap-2 px-2.5 py-1.5 text-left hover:bg-sidebar-accent/60"
                  onClick={() => onOpenMatch(m.path, m.line)}
                >
                  <Icon className={cn("mt-0.5 size-3.5 shrink-0", className)} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-mono text-[11px] text-foreground/90">
                      {highlightQueryMatch(m.snippet.trim(), query, caseSensitive)}
                    </span>
                    <span className="block truncate text-[10.5px] text-muted-foreground">
                      {m.path}:{m.line}
                    </span>
                  </span>
                </button>
              );
            })}
    </div>
  );
}

function SidebarFileRow({
  path,
  indexes,
  baseIndexes,
  dirIndexes,
  hideDir = false,
  depth = 0,
  onClick,
}: {
  path: string;
  indexes?: readonly number[];
  baseIndexes?: readonly number[];
  dirIndexes?: readonly number[];
  hideDir?: boolean;
  depth?: number;
  onClick: () => void;
}) {
  const slash = path.lastIndexOf("/");
  const base = path.slice(slash + 1);
  const dir = slash >= 0 ? path.slice(0, slash) : "";
  const { Icon, className } = getFileIcon(path);
  const useSplit = baseIndexes !== undefined || dirIndexes !== undefined;

  return (
    <button
      type="button"
      style={depth > 0 ? { paddingLeft: 10 + depth * INDENT_PX } : undefined}
      className={cn(
        "flex w-full cursor-pointer items-center gap-2 py-1 pr-2.5 text-left text-[12px] hover:bg-sidebar-accent/60",
        depth === 0 && "px-2.5",
      )}
      onClick={onClick}
    >
      <Icon className={cn("size-3.5 shrink-0", className)} />
      <span className="min-w-0 flex-1 truncate">
        {useSplit ? (
          <MatchText text={base} indexes={baseIndexes} />
        ) : (
          <MatchText text={base} indexes={indexes} offset={slash + 1} />
        )}
        {!hideDir && dir ? (
          <span className="ml-1.5 text-[10.5px] text-muted-foreground">
            {useSplit ? <MatchText text={dir} indexes={dirIndexes} /> : <MatchText text={dir} indexes={indexes} />}
          </span>
        ) : null}
      </span>
    </button>
  );
}

function SectionLabel({
  children,
  folded,
  onToggle,
  count,
}: {
  children: ReactNode;
  folded: boolean;
  onToggle: () => void;
  count: number;
}) {
  const Chevron = folded ? ChevronRight : ChevronDown;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={!folded}
      className="flex w-full cursor-pointer items-center gap-0.5 px-2 pb-0.5 pt-1.5 text-left text-[10px] font-medium uppercase tracking-wide text-muted-foreground hover:text-foreground"
    >
      <Chevron className="size-3 shrink-0" />
      <span className="truncate">{children}</span>
      <span className="ml-auto shrink-0 tabular-nums normal-case">{count}</span>
    </button>
  );
}

function TreeHeaderRow({
  kind,
  path,
  label,
  depth,
  count,
  collapsed,
  onClick,
}: {
  kind: "folder" | "file";
  path?: string;
  label: string;
  depth: number;
  count: number;
  collapsed: boolean;
  onClick: () => void;
}) {
  const fileIcon = kind === "file" && path ? getFileIcon(path) : null;
  const FileIcon = fileIcon?.Icon;
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ paddingLeft: 8 + depth * INDENT_PX }}
      className="flex w-full cursor-pointer items-center gap-1.5 py-1 pr-2 text-left text-[11.5px] hover:bg-sidebar-accent/60"
    >
      {collapsed ? (
        <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
      ) : (
        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
      )}
      {FileIcon ? <FileIcon className={cn("size-3.5 shrink-0", fileIcon?.className)} /> : null}
      <span
        className={cn(
          "min-w-0 flex-1 truncate",
          kind === "folder" ? "font-medium text-muted-foreground" : "font-medium text-foreground",
        )}
      >
        {label}
      </span>
      <span className="ml-auto shrink-0 rounded-sm bg-muted/60 px-1.5 py-0.5 text-[10px] tabular-nums text-muted-foreground">
        {count}
      </span>
    </button>
  );
}
