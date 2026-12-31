import { Fragment, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, TerminalSquare, TextSearch } from "lucide-react";
import { PaletteEmpty, PaletteSectionLabel, PaletteShell, type PaletteHint } from "@/components/palette";
import { ProjectDot } from "@/components/project";
import { IconButton } from "@/components/ui/icon-button";
import { MatchText } from "@/components/ui/match-text";
import { uiStore, useUI, type SessionInfo } from "@/store/ui";
import { checkoutInFront, pickedCheckout, splitCheckoutId } from "@/lib/checkout";
import { focusSession, isUnbound } from "@/lib/sessions";
import { createPathIndex, fuzzySearch, type FuzzyKey, type PathHit } from "@/lib/fuzzy";
import { buildSearchTree, flattenSearchTree, type SearchViewMode } from "@/lib/textSearchTree";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { FileIcon, openAbsoluteFile, openFileViewer, type ProjectSymbol, type SearchMatch } from "@/features/files";
import { SymbolIcon } from "@/features/files/SymbolIcon";
import type { OutlineKind } from "@/lib/fileOutline";
import { cn } from "@/lib/utils";
import { SearchScrollback } from "../../../wailsjs/go/main/App";
import { parseGlobs, splitLineSuffix } from "./fuzzy";
import { useAgentPlans, useProjectFiles, useProjectSymbols, useTextSearch } from "./quickOpenData";
import { FileResultRow } from "./FileResultRow";
import { TextResultRow } from "./TextResultRow";
import { TextSearchToolbar } from "./TextSearchToolbar";

type TerminalItem = {
  id: string;
  label: string;
  projectLabel: string;
  projectColor?: string;
  agent: string;
  snippet?: string;
  indexes?: readonly number[];
};

type QuickOpenFileEntry =
  | { kind: "project"; path: string; displayPath: string }
  | { kind: "plan"; path: string; displayPath: string };

type QuickOpenRow =
  | { kind: "symbol"; key: string; section?: string; symbol: ProjectSymbol; indexes?: readonly number[] }
  | { kind: "tree-node"; key: string; nodeKind: "folder" | "file"; path: string; label: string; depth: number; count: number; collapsed: boolean }
  | { kind: "text-match"; key: string; match: SearchMatch; depth?: number; hidePath?: boolean }
  | { kind: "literal"; key: string; section: string; path: string }
  | { kind: "file"; key: string; section?: string; hit: PathHit<QuickOpenFileEntry> }
  | { kind: "terminal"; key: string; section?: string; item: TerminalItem };

const MAX_FILES = 50;
const MAX_FILES_EMPTY = 30;
const MAX_PLANS_EMPTY = 6;
const MAX_SYMBOLS = 80;
const MAX_TERMINALS_WITH_QUERY = 8;

const FILE_HINTS: readonly PaletteHint[] = [
  { keys: "↑↓", label: "Navigate" },
  { keys: "↵", label: "Open" },
  { keys: "#", label: "Symbols" },
  { keys: "?", label: "Text" },
  { keys: "Esc", label: "Close" },
];

const SUBMODE_HINTS: readonly PaletteHint[] = [
  { keys: "↑↓", label: "Navigate" },
  { keys: "↵", label: "Open" },
  { keys: "Esc", label: "Close" },
];

function shortenHomePath(path: string): string {
  return path.replace(/^\/(?:Users|home)\/[^/]+\//, "~/");
}

const SYMBOL_KEYS: readonly FuzzyKey<ProjectSymbol>[] = [
  { text: (s) => s.name },
  { text: (s) => s.path, weight: 0.35 },
];

type SessionSearchCandidate = {
  session: SessionInfo;
  projectLabel: string;
  projectColor?: string;
  location: string;
};

const SESSION_KEYS: readonly FuzzyKey<SessionSearchCandidate>[] = [
  { text: (c) => c.session.name },
  { text: (c) => c.location, weight: 0.5 },
];

/** True when input looks like a literal filesystem path (`/`, `~/`, `./`, `~`). */
function looksLikePath(raw: string): boolean {
  return raw.startsWith("/") || raw.startsWith("~/") || raw.startsWith("./") || raw === "~";
}

const rowClass = (active: boolean) =>
  cn(
    "flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors",
    active ? "bg-accent text-accent-foreground" : "text-foreground/90 hover:bg-hover",
  );

/**
 * Cmd-P: files by fuzzy name (add `:line` to open at a line, or type `/`, `~/`,
 * `./` for a literal path), `#` for symbols, `?` for text in files.
 */
export function QuickOpen() {
  const open = useUI((s) => s.quickOpen);
  const projects = useUI((s) => s.projects);
  const sessions = useUI((s) => s.sessions);
  const sessionAgents = useUI((s) => s.sessionAgents);
  const focusedSessionId = useUI((s) => s.focusedSessionId);
  // The one in front, else what the sidebar is on, else the first project.
  const checkout = useUI((s) => checkoutInFront(s) ?? pickedCheckout(s) ?? s.projects[0]?.id ?? null);
  const [q, setQ] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [viewMode, setViewMode] = useState<SearchViewMode>("list");
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [include, setInclude] = useState("");
  const [exclude, setExclude] = useState("");
  const [contentHits, setContentHits] = useState<Record<string, string>>({});
  const inputRef = useRef<HTMLInputElement>(null);

  const trimmed = q.trimStart();
  const symbolMode = trimmed.startsWith("#");
  const textMode = trimmed.startsWith("?");
  const fileMode = !symbolMode && !textMode;
  const body = symbolMode || textMode ? trimmed.slice(1) : q;
  // Ranking tens of thousands of paths can lag a keystroke; let typing win.
  const deferredBody = useDeferredValue(body);
  const { query: fileQuery, line: fileLine } = splitLineSuffix(fileMode ? deferredBody : "");

  const { projectId, worktree } = splitCheckoutId(checkout ?? "");
  const project = useMemo(() => projects.find((p) => p.id === projectId) ?? null, [projects, projectId]);
  const placeName = project ? [project.name, worktree.split("/").pop()].filter(Boolean).join(" · ") : "";

  const { files, loading: filesLoading } = useProjectFiles(checkout, open);
  const { plans } = useAgentPlans(open);
  const { symbols, loading: symbolsLoading } = useProjectSymbols(checkout, open && symbolMode);
  const textOpts = useMemo(
    () => ({ caseSensitive, wholeWord, include: parseGlobs(include), exclude: parseGlobs(exclude) }),
    [caseSensitive, wholeWord, include, exclude],
  );
  const text = useTextSearch(checkout, body, textOpts, open && textMode);

  const treeRows = useMemo(
    () => (textMode && viewMode === "tree" ? flattenSearchTree(buildSearchTree(text.matches), collapsed) : []),
    [textMode, viewMode, text.matches, collapsed],
  );

  const toggleCollapsed = (path: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  // Terminal output is searched in file mode, next to the files.
  useEffect(() => {
    const query = body.trim();
    if (!open || !fileMode || query.length < 2) {
      setContentHits({});
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void SearchScrollback(
        query,
        sessions.map((s) => s.id),
      )
        .then((hits) => {
          if (cancelled) return;
          const next: Record<string, string> = {};
          for (const h of (hits || []) as Array<{ sessionId?: string; snippet?: string }>) {
            if (h?.sessionId && h.snippet) next[h.sessionId] = h.snippet;
          }
          setContentHits(next);
        })
        .catch(() => {
          if (!cancelled) setContentHits({});
        });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [body, open, fileMode, sessions]);

  const trimmedFileQuery = fileQuery.trim();
  const literalPath = fileMode && looksLikePath(trimmedFileQuery) ? trimmedFileQuery : null;

  const fileEntries = useMemo<QuickOpenFileEntry[]>(
    () => [
      ...files.map((p): QuickOpenFileEntry => ({ kind: "project", path: p, displayPath: p })),
      ...plans.map(
        (plan): QuickOpenFileEntry => ({
          kind: "plan",
          path: plan.path,
          displayPath: shortenHomePath(plan.path),
        }),
      ),
    ],
    [files, plans],
  );

  const searchFileEntries = useMemo(
    () => createPathIndex(fileEntries, (entry) => entry.displayPath),
    [fileEntries],
  );

  const fileHits = useMemo<PathHit<QuickOpenFileEntry>[]>(() => {
    if (!fileMode) return [];
    if (trimmedFileQuery) {
      return searchFileEntries(fileQuery, MAX_FILES);
    }
    const projectSlice = files
      .slice(0, MAX_FILES_EMPTY)
      .map((p): PathHit<QuickOpenFileEntry> => ({
        item: { kind: "project", path: p, displayPath: p },
        score: 0,
        indexes: [],
      }));
    const planSlice = plans
      .slice(0, MAX_PLANS_EMPTY)
      .map((plan): PathHit<QuickOpenFileEntry> => ({
        item: { kind: "plan", path: plan.path, displayPath: shortenHomePath(plan.path) },
        score: 0,
        indexes: [],
      }));
    return [...planSlice, ...projectSlice];
  }, [fileMode, fileQuery, trimmedFileQuery, searchFileEntries, files, plans]);

  const sessionCandidates = useMemo<SessionSearchCandidate[]>(
    () =>
      sessions.map((session) => {
        const p = !isUnbound(session.projectId) ? projects.find((proj) => proj.id === session.projectId) : undefined;
        const projectLabel = p?.name || "Home";
        return { session, projectLabel, projectColor: p?.color, location: `${projectLabel} ${session.cwd}` };
      }),
    [sessions, projects],
  );

  const terminals = useMemo<TerminalItem[]>(() => {
    if (!fileMode) return [];
    const query = deferredBody.trim();
    if (!query) {
      return sessionCandidates.map((c) => ({
        id: c.session.id,
        label: c.session.name,
        projectLabel: c.projectLabel,
        projectColor: c.projectColor,
        agent: sessionAgents[c.session.id] || "",
      }));
    }
    const ranked = fuzzySearch(query, sessionCandidates, {
      keys: SESSION_KEYS,
      limit: MAX_TERMINALS_WITH_QUERY,
      boost: (c) => (c.session.projectId === projectId ? 0.02 : 0),
    });
    const seen = new Set<string>();
    const out: TerminalItem[] = ranked.map((hit) => {
      seen.add(hit.item.session.id);
      return {
        id: hit.item.session.id,
        label: hit.item.session.name,
        projectLabel: hit.item.projectLabel,
        projectColor: hit.item.projectColor,
        agent: sessionAgents[hit.item.session.id] || "",
        snippet: contentHits[hit.item.session.id],
        indexes: hit.indexes[0],
      };
    });
    // Include terminals whose scrollback matched even if their name didn't.
    for (const c of sessionCandidates) {
      if (out.length >= MAX_TERMINALS_WITH_QUERY) break;
      if (seen.has(c.session.id)) continue;
      const snippet = contentHits[c.session.id];
      if (!snippet) continue;
      out.push({
        id: c.session.id,
        label: c.session.name,
        projectLabel: c.projectLabel,
        projectColor: c.projectColor,
        agent: sessionAgents[c.session.id] || "",
        snippet,
      });
    }
    return out;
  }, [fileMode, deferredBody, sessionCandidates, sessionAgents, contentHits, projectId]);

  const symbolHits = useMemo(() => {
    if (!symbolMode) return [];
    return fuzzySearch(deferredBody, symbols, { keys: SYMBOL_KEYS, limit: MAX_SYMBOLS });
  }, [symbolMode, deferredBody, symbols]);

  const rows = useMemo<QuickOpenRow[]>(() => {
    if (symbolMode) {
      return symbolHits.map(({ item: symbol, indexes }, i) => ({
        kind: "symbol",
        key: `s:${symbol.path}:${symbol.line}:${symbol.name}:${i}`,
        section: i === 0 ? "Symbols" : undefined,
        symbol,
        indexes: indexes[0],
      }));
    }
    if (textMode) {
      if (text.tooShort) return [];
      if (viewMode === "tree") {
        return treeRows.map((row, i) =>
          row.kind === "folder" || row.kind === "file"
            ? {
                kind: "tree-node",
                key: `tr:${row.kind}:${row.path}`,
                nodeKind: row.kind,
                path: row.path,
                label: row.label,
                depth: row.depth,
                count: row.count,
                collapsed: row.collapsed,
              }
            : {
                kind: "text-match",
                key: `tm:${row.path}:${row.line}:${row.match.column}:${i}`,
                match: row.match,
                depth: row.depth,
                hidePath: true,
              },
        );
      }
      return text.matches.map((match) => ({
        kind: "text-match",
        key: `m:${match.path}:${match.line}:${match.column}`,
        match,
      }));
    }

    const fileHeading = placeName ? `Files in ${placeName}` : "Files";
    const fileRows: QuickOpenRow[] = fileHits.map((hit, i) => ({
      kind: "file",
      key: `${hit.item.kind}:${hit.item.path}`,
      section: i === 0 ? fileHeading : undefined,
      hit,
    }));
    const terminalRows: QuickOpenRow[] = terminals.map((item, i) => ({
      kind: "terminal",
      key: `t:${item.id}`,
      section: i === 0 ? "Terminals" : undefined,
      item,
    }));
    const literalRows: QuickOpenRow[] = literalPath
      ? [{ kind: "literal", key: `literal:${literalPath}`, section: "Open path", path: literalPath }]
      : [];

    // Typing is mostly for files; with nothing typed, terminals come first.
    return trimmedFileQuery ? [...literalRows, ...fileRows, ...terminalRows] : [...terminalRows, ...fileRows];
  }, [symbolMode, symbolHits, textMode, text.tooShort, text.matches, viewMode, treeRows, placeName, fileHits, terminals, literalPath, trimmedFileQuery]);

  const close = () => uiStore.set({ quickOpen: false });

  const openFile = (path: string, line?: number) => {
    if (!projectId) return;
    close();
    openFileViewer({
      projectId,
      repoPath: worktree || undefined,
      path,
      revealLine: line,
      revealToken: line ? Date.now() : undefined,
      preview: true,
    });
  };

  const openPlan = (path: string, line?: number) => {
    close();
    openAbsoluteFile(path, line);
  };

  const openLiteralPath = (raw: string, line?: number) => {
    close();
    if (raw.startsWith("./")) {
      const rel = raw.slice(2);
      if (rel) {
        openFile(rel, line);
        return;
      }
    }
    openAbsoluteFile(raw, line);
  };

  const selectRow = (row: QuickOpenRow | undefined) => {
    if (!row) return;
    switch (row.kind) {
      case "symbol":
        openFile(row.symbol.path, Number(row.symbol.line) || 1);
        break;
      case "tree-node":
        toggleCollapsed(row.path);
        break;
      case "text-match":
        openFile(row.match.path, row.match.line);
        break;
      case "literal":
        openLiteralPath(row.path, fileLine);
        break;
      case "file":
        if (row.hit.item.kind === "plan") openPlan(row.hit.item.path, fileLine);
        else openFile(row.hit.item.path, fileLine);
        break;
      case "terminal":
        close();
        void focusSession(row.item.id);
        break;
    }
  };

  const toggleTextMode = () => {
    setQ(textMode ? body : `?${body}`);
    inputRef.current?.focus();
  };

  const placeholder = symbolMode
    ? "Search symbols"
    : textMode
      ? "Search text in files"
      : "Search files and terminals, # for symbols, ? for text";

  const status = symbolMode
    ? symbolsLoading && symbols.length === 0
      ? "Indexing…"
      : `${symbolHits.length}${symbols.length > symbolHits.length ? `/${symbols.length}` : ""}`
    : textMode
      ? text.tooShort
        ? "Type 2+ chars"
        : text.loading && text.matches.length === 0
          ? "Searching…"
          : `${text.matches.length}`
      : fileEntries.length && trimmedFileQuery
        ? `${fileHits.length}/${fileEntries.length}`
        : filesLoading && files.length === 0
          ? "Indexing…"
          : undefined;

  const emptyMessage = symbolMode
    ? symbolsLoading
      ? "Indexing symbols…"
      : "No matching symbols"
    : textMode
      ? text.tooShort
        ? "Type at least 2 characters"
        : text.loading
          ? "Searching…"
          : "No matches"
      : filesLoading && files.length === 0
        ? "Indexing files…"
        : "No matches";

  return (
    <PaletteShell
      open={open}
      size="lg"
      keepQuery
      inputRef={inputRef}
      onOpenChange={(v) => uiStore.set({ quickOpen: v, paletteOpen: v ? false : uiStore.get().paletteOpen })}
      label={symbolMode ? "Go to symbol" : textMode ? "Search text in files" : "Quick open"}
      query={q}
      onQueryChange={setQ}
      placeholder={placeholder}
      status={status}
      action={
        <IconButton
          size="md"
          label={textMode ? "Search file names" : "Search text in files"}
          aria-pressed={textMode}
          onMouseDown={(e) => e.preventDefault()}
          onClick={toggleTextMode}
          className={cn(textMode && "bg-primary/15 text-foreground")}
        >
          <TextSearch />
        </IconButton>
      }
      subHeader={
        textMode ? (
          <div className="border-b border-border/60">
            <TextSearchToolbar
              caseSensitive={caseSensitive}
              wholeWord={wholeWord}
              viewMode={viewMode}
              include={include}
              exclude={exclude}
              onToggleCase={() => setCaseSensitive((v) => !v)}
              onToggleWord={() => setWholeWord((v) => !v)}
              onToggleViewMode={() => setViewMode((v) => (v === "list" ? "tree" : "list"))}
              onInclude={setInclude}
              onExclude={setExclude}
            />
          </div>
        ) : null
      }
      itemCount={rows.length}
      hints={fileMode ? FILE_HINTS : SUBMODE_HINTS}
      onSubmit={(index) => selectRow(rows[index])}
    >
      {({ activeIndex, setActiveIndex, optionId }) =>
        rows.length === 0 ? (
          <PaletteEmpty>{emptyMessage}</PaletteEmpty>
        ) : (
          rows.map((row, index) => {
            const active = index === activeIndex;
            const section = "section" in row ? row.section : undefined;
            return (
              <Fragment key={row.key}>
                {section ? <PaletteSectionLabel>{section}</PaletteSectionLabel> : null}
                {row.kind === "symbol" ? (
                  <button
                    id={optionId(index)}
                    type="button"
                    role="option"
                    aria-selected={active}
                    tabIndex={-1}
                    data-palette-index={index}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => selectRow(row)}
                    className={rowClass(active)}
                  >
                    <SymbolIcon kind={row.symbol.kind as OutlineKind} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">
                        <MatchText text={row.symbol.name || ""} indexes={row.indexes} />
                      </span>
                      <span className="mt-0.5 block truncate text-meta text-muted-foreground">
                        {row.symbol.kind} · {row.symbol.path}:{row.symbol.line}
                      </span>
                    </span>
                  </button>
                ) : row.kind === "tree-node" ? (
                  <button
                    id={optionId(index)}
                    type="button"
                    role="option"
                    aria-selected={active}
                    tabIndex={-1}
                    data-palette-index={index}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => selectRow(row)}
                    style={{ paddingLeft: 10 + row.depth * 14 }}
                    className={cn(rowClass(active), "gap-1.5 py-1 text-xs")}
                  >
                    {row.collapsed ? (
                      <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
                    )}
                    {row.nodeKind === "file" ? <FileIcon path={row.path} /> : null}
                    <span
                      className={cn(
                        "min-w-0 flex-1 truncate font-medium",
                        row.nodeKind === "folder" ? "text-muted-foreground" : "text-foreground",
                      )}
                    >
                      {row.label}
                    </span>
                    <span className="shrink-0 rounded-sm bg-muted/60 px-1.5 py-0.5 text-micro tabular-nums text-muted-foreground">
                      {row.count}
                    </span>
                  </button>
                ) : row.kind === "text-match" ? (
                  <button
                    id={optionId(index)}
                    type="button"
                    role="option"
                    aria-selected={active}
                    tabIndex={-1}
                    data-palette-index={index}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => selectRow(row)}
                    style={row.depth !== undefined ? { paddingLeft: 10 + row.depth * 14 } : undefined}
                    className={cn(rowClass(active), row.hidePath && "gap-2 py-1")}
                  >
                    <TextResultRow
                      match={row.match}
                      query={body}
                      caseSensitive={caseSensitive}
                      hidePath={row.hidePath}
                    />
                  </button>
                ) : row.kind === "literal" ? (
                  <button
                    id={optionId(index)}
                    type="button"
                    role="option"
                    aria-selected={active}
                    tabIndex={-1}
                    data-palette-index={index}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => selectRow(row)}
                    className={rowClass(active)}
                  >
                    <FileResultRow path={row.path} tag="Open path" />
                  </button>
                ) : row.kind === "file" ? (
                  <button
                    id={optionId(index)}
                    type="button"
                    role="option"
                    aria-selected={active}
                    tabIndex={-1}
                    data-palette-index={index}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => selectRow(row)}
                    className={rowClass(active)}
                  >
                    <FileResultRow
                      path={row.hit.item.displayPath}
                      baseIndexes={row.hit.baseIndexes}
                      dirIndexes={row.hit.dirIndexes}
                      indexes={row.hit.indexes}
                    />
                    {row.hit.item.kind === "plan" ? (
                      <span className="shrink-0 rounded bg-primary/15 px-1.5 py-0.5 text-micro font-medium text-primary">
                        Plan
                      </span>
                    ) : null}
                  </button>
                ) : (
                  <button
                    id={optionId(index)}
                    type="button"
                    role="option"
                    aria-selected={active}
                    tabIndex={-1}
                    data-palette-index={index}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => selectRow(row)}
                    className={cn(rowClass(active), focusedSessionId === row.item.id && "text-foreground")}
                  >
                    {row.item.agent ? (
                      <AgentIcon agent={row.item.agent} />
                    ) : (
                      <TerminalSquare className="size-4 shrink-0 text-muted-foreground" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">
                        <MatchText text={row.item.label} indexes={row.item.indexes} />
                        <span className="ml-2 text-xs text-muted-foreground">
                          {row.item.projectColor ? (
                            <ProjectDot color={row.item.projectColor} className="mr-1.5 align-middle" />
                          ) : null}
                          {row.item.projectLabel}
                        </span>
                      </span>
                      {row.item.snippet ? (
                        <span className="mt-0.5 block truncate text-meta text-muted-foreground">{row.item.snippet}</span>
                      ) : null}
                    </span>
                  </button>
                )}
              </Fragment>
            );
          })
        )
      }
    </PaletteShell>
  );
}
