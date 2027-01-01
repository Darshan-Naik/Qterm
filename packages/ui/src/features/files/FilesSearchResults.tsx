import { useMemo, useRef, useState, type ReactNode } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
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
import { FileIcon } from "./FileIcon";
import type { SearchMatch } from "./types";

const NAME_HITS_KEY = "name:";
const INDENT_PX = 12;

type DisplayRow =
  | { kind: "section"; id: "files" | "contents"; label: string; count: number; folded: boolean }
  | { kind: "match-summary"; key: string; matches: number; files: number }
  | { kind: "file-folder"; key: string; path: string; label: string; depth: number; count: number; collapsed: boolean }
  | {
      kind: "file-item";
      key: string;
      path: string;
      indexes?: readonly number[];
      baseIndexes?: readonly number[];
      dirIndexes?: readonly number[];
      hideDir: boolean;
      depth: number;
    }
  | { kind: "match-header"; key: string; headerKind: "folder" | "file"; path: string; label: string; depth: number; count: number; collapsed: boolean }
  | { kind: "match-tree"; key: string; path: string; line: number; depth: number; snippet: string }
  | { kind: "match-flat"; key: string; match: SearchMatch }
  | { kind: "loading-contents"; key: string };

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
  collapsed: ReadonlySet<string>;
  onTogglePath: (path: string) => void;
  onOpenFile: (path: string) => void;
  onOpenMatch: (path: string, line: number) => void;
}) {
  const [filesFolded, setFilesFolded] = useState(false);
  const [contentsFolded, setContentsFolded] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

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

  const normalizedMatches = useMemo(
    () => matches.map((m) => (m.path.startsWith("./") ? { ...m, path: m.path.slice(2) } : m)),
    [matches],
  );
  const matchFileCount = useMemo(
    () => new Set(normalizedMatches.map((m) => m.path)).size,
    [normalizedMatches],
  );

  const matchTreeRows = useMemo(
    () => (viewMode === "tree" ? flattenSearchTree(buildSearchTree(normalizedMatches), collapsed) : []),
    [viewMode, normalizedMatches, collapsed],
  );

  const displayRows = useMemo<DisplayRow[]>(() => {
    const out: DisplayRow[] = [];
    if (files.length > 0) {
      out.push({ kind: "section", id: "files", label: "Files", count: files.length, folded: filesFolded });
      if (!filesFolded) {
        if (viewMode === "tree") {
          for (const row of fileTreeRows) {
            if (row.kind === "folder") {
              out.push({
                kind: "file-folder",
                key: `folder:${row.path}`,
                path: row.path,
                label: row.label,
                depth: row.depth,
                count: row.count,
                collapsed: row.collapsed,
              });
            } else {
              out.push({
                kind: "file-item",
                key: `file:${row.path}`,
                path: row.path,
                baseIndexes: row.item.baseIndexes,
                hideDir: true,
                depth: row.depth,
              });
            }
          }
        } else {
          for (const hit of files) {
            out.push({
              kind: "file-item",
              key: `file:${hit.item}`,
              path: hit.item,
              baseIndexes: hit.baseIndexes,
              dirIndexes: hit.dirIndexes,
              indexes: hit.indexes,
              hideDir: false,
              depth: 0,
            });
          }
        }
      }
    }

    if (normalizedMatches.length === 0) {
      if (files.length > 0 && loading) {
        out.push({ kind: "loading-contents", key: "loading-contents" });
      }
      return out;
    }

    if (files.length > 0) {
      out.push({
        kind: "section",
        id: "contents",
        label: "In file contents",
        count: normalizedMatches.length,
        folded: contentsFolded,
      });
    } else {
      out.push({
        kind: "match-summary",
        key: "match-summary",
        matches: normalizedMatches.length,
        files: matchFileCount,
      });
    }

    if (files.length === 0 || !contentsFolded) {
      if (viewMode === "tree") {
        for (let i = 0; i < matchTreeRows.length; i++) {
          const row = matchTreeRows[i];
          if (row.kind === "folder" || row.kind === "file") {
            out.push({
              kind: "match-header",
              key: `${row.kind}:${row.path}`,
              headerKind: row.kind,
              path: row.path,
              label: row.label,
              depth: row.depth,
              count: row.count,
              collapsed: row.collapsed,
            });
          } else {
            out.push({
              kind: "match-tree",
              key: `${row.path}:${row.line}:${row.match.column}:${i}`,
              path: row.path,
              line: row.line,
              depth: row.depth,
              snippet: row.match.snippet.trim(),
            });
          }
        }
      } else {
        for (const m of normalizedMatches) {
          out.push({
            kind: "match-flat",
            key: `${m.path}:${m.line}:${m.column}`,
            match: m,
          });
        }
      }
    }
    return out;
  }, [files, filesFolded, viewMode, fileTreeRows, normalizedMatches, matchFileCount, loading, contentsFolded, matchTreeRows]);

  const virtualizer = useVirtualizer({
    count: displayRows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => {
      const row = displayRows[index];
      if (!row) return 26;
      if (row.kind === "match-flat") return 38;
      if (row.kind === "section" || row.kind === "match-summary") return 24;
      return 26;
    },
    overscan: 20,
  });

  if (displayRows.length === 0) {
    return (
      <p className="px-3 py-4 text-center text-meta text-muted-foreground">
        {tooShort ? "Type at least 2 characters" : loading ? "Searching…" : "No matches"}
      </p>
    );
  }

  return (
    <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto py-1">
      <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((vItem) => {
          const row = displayRows[vItem.index];
          if (!row) return null;
          let content: ReactNode = null;
          switch (row.kind) {
            case "section":
              content = (
                <SectionLabel
                  folded={row.folded}
                  onToggle={() =>
                    row.id === "files" ? setFilesFolded((v) => !v) : setContentsFolded((v) => !v)
                  }
                  count={row.count}
                >
                  {row.label}
                </SectionLabel>
              );
              break;
            case "match-summary":
              content = (
                <div className="px-3 pb-1 pt-1 text-micro tabular-nums text-muted-foreground">
                  {row.matches} {row.matches === 1 ? "match" : "matches"} in {row.files}{" "}
                  {row.files === 1 ? "file" : "files"}
                </div>
              );
              break;
            case "file-folder":
              content = (
                <TreeHeaderRow
                  kind="folder"
                  label={row.label}
                  depth={row.depth}
                  count={row.count}
                  collapsed={row.collapsed}
                  onClick={() => onTogglePath(`${NAME_HITS_KEY}${row.path}`)}
                />
              );
              break;
            case "file-item":
              content = (
                <SidebarFileRow
                  path={row.path}
                  indexes={row.indexes}
                  baseIndexes={row.baseIndexes}
                  dirIndexes={row.dirIndexes}
                  hideDir={row.hideDir}
                  depth={row.depth}
                  onClick={() => onOpenFile(row.path)}
                />
              );
              break;
            case "match-header":
              content = (
                <TreeHeaderRow
                  kind={row.headerKind}
                  path={row.path}
                  label={row.label}
                  depth={row.depth}
                  count={row.count}
                  collapsed={row.collapsed}
                  onClick={() => onTogglePath(row.path)}
                />
              );
              break;
            case "match-tree":
              content = (
                <button
                  type="button"
                  style={{ paddingLeft: 10 + row.depth * INDENT_PX }}
                  className="flex w-full cursor-pointer items-center gap-1.5 py-1 pr-2 text-left hover:bg-hover"
                  onClick={() => onOpenMatch(row.path, row.line)}
                >
                  <span className="w-7 shrink-0 text-right font-mono text-micro tabular-nums text-muted-foreground/70">
                    {row.line}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-mono text-meta text-foreground/90">
                    {highlightQueryMatch(row.snippet, query, caseSensitive)}
                  </span>
                </button>
              );
              break;
            case "match-flat": {
              const m = row.match;
              content = (
                <button
                  type="button"
                  className="flex w-full cursor-pointer items-start gap-2 px-2.5 py-1.5 text-left hover:bg-hover"
                  onClick={() => onOpenMatch(m.path, m.line)}
                >
                  <FileIcon path={m.path} className="mt-0.5" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-mono text-meta text-foreground/90">
                      {highlightQueryMatch(m.snippet.trim(), query, caseSensitive)}
                    </span>
                    <span className="block truncate text-meta text-muted-foreground">
                      {m.path}:{m.line}
                    </span>
                  </span>
                </button>
              );
              break;
            }
            case "loading-contents":
              content = (
                <p className="px-3 py-2 text-meta text-muted-foreground">Searching file contents…</p>
              );
              break;
          }
          return (
            <div
              key={row.kind === "section" ? `sec:${row.id}` : row.key}
              data-index={vItem.index}
              ref={virtualizer.measureElement}
              className="absolute left-0 top-0 w-full"
              style={{ transform: `translateY(${vItem.start}px)` }}
            >
              {content}
            </div>
          );
        })}
      </div>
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
  const useSplit = baseIndexes !== undefined || dirIndexes !== undefined;

  return (
    <button
      type="button"
      style={depth > 0 ? { paddingLeft: 10 + depth * INDENT_PX } : undefined}
      className={cn(
        "flex w-full cursor-pointer items-center gap-2 py-1 pr-2.5 text-left text-xs hover:bg-hover",
        depth === 0 && "px-2.5",
      )}
      onClick={onClick}
    >
      <FileIcon path={path} />
      <span className="min-w-0 flex-1 truncate">
        {useSplit ? (
          <MatchText text={base} indexes={baseIndexes} />
        ) : (
          <MatchText text={base} indexes={indexes} offset={slash + 1} />
        )}
        {!hideDir && dir ? (
          <span className="ml-1.5 text-meta text-muted-foreground">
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
      className="flex w-full cursor-pointer items-center gap-0.5 px-2 pb-0.5 pt-1.5 text-left text-meta font-medium uppercase tracking-wide text-muted-foreground hover:text-foreground"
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
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ paddingLeft: 8 + depth * INDENT_PX }}
      className="flex w-full cursor-pointer items-center gap-1.5 py-1 pr-2 text-left text-xs hover:bg-hover"
    >
      {collapsed ? (
        <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
      ) : (
        <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
      )}
      {kind === "file" && path ? <FileIcon path={path} /> : null}
      <span className="min-w-0 flex-1 truncate text-foreground/90">{label}</span>
      <span className="shrink-0 text-micro tabular-nums text-muted-foreground">{count}</span>
    </button>
  );
}
