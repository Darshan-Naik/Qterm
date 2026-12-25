import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Command } from "cmdk";
import { Braces, ChevronDown, ChevronRight, Search, TerminalSquare, TextSearch } from "lucide-react";
import { ProjectDot } from "@/components/project";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { WithTooltip } from "@/components/ui/tooltip";
import { MatchText } from "@/components/ui/match-text";
import { SearchCommand } from "@/components/ui/search-command";
import { uiStore, useUI, type SessionInfo } from "@/store/ui";
import { focusSession, isUnbound } from "@/lib/sessions";
import { createPathIndex, fuzzySearch, type FuzzyKey, type PathHit } from "@/lib/fuzzy";
import { buildSearchTree, flattenSearchTree, type SearchViewMode } from "@/lib/textSearchTree";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { getFileIcon, openAbsoluteFile, openFileViewer, type ProjectSymbol } from "@/features/files";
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

const MAX_FILES = 50;
const MAX_FILES_EMPTY = 30;
const MAX_PLANS_EMPTY = 6;
const MAX_SYMBOLS = 80;
const MAX_TERMINALS_WITH_QUERY = 8;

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

const groupClass = cn(
  "relative mt-1 first:mt-0",
  "[&_[cmdk-group-heading]]:pointer-events-none",
  "[&_[cmdk-group-heading]]:px-2.5",
  "[&_[cmdk-group-heading]]:pb-1",
  "[&_[cmdk-group-heading]]:pt-2",
  "[&_[cmdk-group-heading]]:text-[11px]",
  "[&_[cmdk-group-heading]]:font-medium",
  "[&_[cmdk-group-heading]]:uppercase",
  "[&_[cmdk-group-heading]]:tracking-[0.08em]",
  "[&_[cmdk-group-heading]]:text-muted-foreground/55",
);
const itemClass =
  "flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] aria-selected:bg-accent";
const emptyClass = "px-2 py-6 text-center text-[13px] text-muted-foreground";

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
  const activeScope = useUI((s) => s.activeScope);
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

  // The project the focused terminal is in, else the active one, else the first.
  const projectId = useMemo(() => {
    const focused = sessions.find((s) => s.id === focusedSessionId);
    if (focused && !isUnbound(focused.projectId) && projects.some((p) => p.id === focused.projectId)) {
      return focused.projectId;
    }
    if (activeScope && !isUnbound(activeScope) && projects.some((p) => p.id === activeScope)) return activeScope;
    return projects[0]?.id ?? null;
  }, [sessions, focusedSessionId, activeScope, projects]);
  const project = useMemo(() => projects.find((p) => p.id === projectId) ?? null, [projects, projectId]);
  const projectName = project?.name ?? "";

  const { files, loading: filesLoading } = useProjectFiles(projectId, open);
  const { plans } = useAgentPlans(open);
  const { symbols, loading: symbolsLoading } = useProjectSymbols(projectId, open && symbolMode);
  const textOpts = useMemo(
    () => ({ caseSensitive, wholeWord, include: parseGlobs(include), exclude: parseGlobs(exclude) }),
    [caseSensitive, wholeWord, include, exclude],
  );
  const text = useTextSearch(projectId, body, textOpts, open && textMode);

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

  // The kept query is selected on open, so typing replaces it.
  useEffect(() => {
    if (!open) return;
    const raf = requestAnimationFrame(() => inputRef.current?.select());
    return () => cancelAnimationFrame(raf);
  }, [open]);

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

  const close = () => uiStore.set({ quickOpen: false });

  const openFile = (path: string, line?: number) => {
    if (!projectId) return;
    close();
    openFileViewer({ projectId, path, revealLine: line, revealToken: line ? Date.now() : undefined, preview: true });
  };

  const openPlan = (path: string, line?: number) => {
    close();
    openAbsoluteFile(path, line);
  };

  const openLiteralPath = (raw: string, line?: number) => {
    close();
    if (raw.startsWith("./")) {
      const rel = raw.slice(2);
      if (projectId && rel) {
        openFileViewer({ projectId, path: rel, revealLine: line, revealToken: line ? Date.now() : undefined, preview: true });
        return;
      }
      if (project?.path) {
        openAbsoluteFile(`${project.path.replace(/\/+$/, "")}/${rel}`, line);
        return;
      }
    }
    openAbsoluteFile(raw, line);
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
          : "";

  let list: ReactNode;
  if (symbolMode) {
    list =
      symbolHits.length === 0 ? (
        <div className={emptyClass}>{symbolsLoading ? "Indexing symbols…" : "No symbols"}</div>
      ) : (
        <Command.Group heading="Symbols" className={groupClass}>
          {symbolHits.map(({ item: symbol, indexes }, i) => (
            <Command.Item
              key={`${symbol.path}:${symbol.line}:${symbol.name}:${i}`}
              value={`s:${symbol.path}:${symbol.line}:${symbol.name}:${i}`}
              onSelect={() => openFile(symbol.path, Number(symbol.line) || 1)}
              className={itemClass}
            >
              <Braces className="size-4 shrink-0 opacity-50" />
              <span className="min-w-0 flex-1">
                <span className="block truncate">
                  <MatchText text={symbol.name || ""} indexes={indexes[0]} />
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                  {symbol.kind} · {symbol.path}:{symbol.line}
                </span>
              </span>
            </Command.Item>
          ))}
        </Command.Group>
      );
  } else if (textMode) {
    list = text.tooShort ? (
      <div className={emptyClass}>Type at least 2 characters</div>
    ) : text.matches.length === 0 ? (
      <div className={emptyClass}>{text.loading ? "Searching…" : "No matches"}</div>
    ) : viewMode === "tree" ? (
      treeRows.map((row, i) => {
        if (row.kind === "folder" || row.kind === "file") {
          const fileIcon = row.kind === "file" ? getFileIcon(row.path) : null;
          const FileIcon = fileIcon?.Icon;
          return (
            <Command.Item
              key={`${row.kind}:${row.path}`}
              value={`tr:${row.kind}:${row.path}`}
              onSelect={() => toggleCollapsed(row.path)}
              style={{ paddingLeft: 10 + row.depth * 14 }}
              className={cn(itemClass, "gap-1.5 py-1 text-[12px]")}
            >
              {row.collapsed ? (
                <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
              ) : (
                <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
              )}
              {FileIcon ? <FileIcon className={cn("size-3.5 shrink-0", fileIcon?.className)} /> : null}
              <span
                className={cn(
                  "min-w-0 flex-1 truncate",
                  row.kind === "folder" ? "font-medium text-muted-foreground" : "font-medium text-foreground",
                )}
              >
                {row.label}
              </span>
              <span className="shrink-0 rounded-sm bg-muted/60 px-1.5 py-0.5 text-[10px] tabular-nums text-muted-foreground">
                {row.count}
              </span>
            </Command.Item>
          );
        }
        return (
          <Command.Item
            key={`${row.path}:${row.line}:${row.match.column}:${i}`}
            value={`tm:${row.path}:${row.line}:${row.match.column}:${i}`}
            onSelect={() => openFile(row.path, row.line)}
            style={{ paddingLeft: 10 + row.depth * 14 }}
            className={cn(itemClass, "gap-2 py-1")}
          >
            <TextResultRow match={row.match} query={body} caseSensitive={caseSensitive} hidePath />
          </Command.Item>
        );
      })
    ) : (
      text.matches.map((m) => (
        <Command.Item
          key={`${m.path}:${m.line}:${m.column}`}
          value={`m:${m.path}:${m.line}:${m.column}`}
          onSelect={() => openFile(m.path, m.line)}
          className={itemClass}
        >
          <TextResultRow match={m} query={body} caseSensitive={caseSensitive} />
        </Command.Item>
      ))
    );
  } else {
    const literalItem = literalPath ? (
      <Command.Group key="literal" heading="Open path" className={groupClass}>
        <Command.Item
          key={`literal:${literalPath}`}
          value={`literal:${literalPath}`}
          onSelect={() => openLiteralPath(literalPath, fileLine)}
          className={itemClass}
        >
          <FileResultRow path={literalPath} tag="Open path" />
        </Command.Item>
      </Command.Group>
    ) : null;

    const filesGroup =
      fileHits.length > 0 ? (
        <Command.Group key="files" heading={projectName ? `Files in ${projectName}` : "Files"} className={groupClass}>
          {fileHits.map((hit) => {
            const isPlan = hit.item.kind === "plan";
            return (
              <Command.Item
                key={`${hit.item.kind}:${hit.item.path}`}
                value={`${isPlan ? "p" : "f"}:${hit.item.path}`}
                onSelect={() =>
                  isPlan ? openPlan(hit.item.path, fileLine) : openFile(hit.item.path, fileLine)
                }
                className={itemClass}
              >
                <FileResultRow
                  path={hit.item.displayPath}
                  baseIndexes={hit.baseIndexes}
                  dirIndexes={hit.dirIndexes}
                  indexes={hit.indexes}
                />
                {isPlan ? (
                  <span className="shrink-0 rounded bg-primary/15 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                    Plan
                  </span>
                ) : null}
              </Command.Item>
            );
          })}
        </Command.Group>
      ) : null;

    const terminalsGroup =
      terminals.length > 0 ? (
        <Command.Group key="terminals" heading="Terminals" className={groupClass}>
          {terminals.map((item) => (
            <Command.Item
              key={item.id}
              value={`t:${item.id}`}
              onSelect={() => {
                close();
                void focusSession(item.id);
              }}
              className={cn(itemClass, focusedSessionId === item.id && "text-foreground")}
            >
              {item.agent ? <AgentIcon agent={item.agent} /> : <TerminalSquare className="size-4 shrink-0 opacity-50" />}
              <span className="min-w-0 flex-1">
                <span className="block truncate">
                  <MatchText text={item.label} indexes={item.indexes} />
                  <span className="ml-2 text-[11.5px] text-muted-foreground">
                    {item.projectColor ? <ProjectDot color={item.projectColor} className="mr-1.5 align-middle" /> : null}
                    {item.projectLabel}
                  </span>
                </span>
                {item.snippet ? (
                  <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{item.snippet}</span>
                ) : null}
              </span>
            </Command.Item>
          ))}
        </Command.Group>
      ) : null;

    if (!literalItem && !filesGroup && !terminalsGroup) {
      list = (
        <div className={emptyClass}>
          {filesLoading && files.length === 0 ? "Indexing files…" : "No matches"}
        </div>
      );
    } else {
      // Typing is mostly for files; with nothing typed, terminals come first.
      list = trimmedFileQuery ? [literalItem, filesGroup, terminalsGroup] : [terminalsGroup, filesGroup];
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => uiStore.set({ quickOpen: v, paletteOpen: v ? false : uiStore.get().paletteOpen })}
    >
      <DialogContent
        position="top"
        size="lg"
        showClose={false}
        className="flex flex-col overflow-hidden rounded-lg p-0 shadow-xl"
        aria-describedby={undefined}
      >
        <DialogTitle className="sr-only">Quick open</DialogTitle>
        <SearchCommand className="flex min-h-0 max-h-full flex-col overflow-hidden bg-popover" label="Quick open">
          <div className="flex shrink-0 items-center gap-2 pl-3.5 pr-2.5">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <Command.Input
              ref={inputRef}
              value={q}
              onValueChange={setQ}
              placeholder={placeholder}
              className="h-11 min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-muted-foreground"
            />
            {status ? <span className="shrink-0 text-[11px] tabular-nums text-muted-foreground/70">{status}</span> : null}
            <WithTooltip label={textMode ? "Search file names" : "Search text in files"}>
              <button
                type="button"
                aria-label={textMode ? "Search file names" : "Search text in files"}
                aria-pressed={textMode}
                onMouseDown={(e) => e.preventDefault()}
                onClick={toggleTextMode}
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground",
                  textMode && "bg-primary/15 text-foreground",
                )}
              >
                <TextSearch className="size-4" />
              </button>
            </WithTooltip>
          </div>
          {textMode ? (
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
          ) : null}
          <div className="mx-3 h-px shrink-0 bg-secondary" />
          <Command.List className="min-h-0 flex-1 overflow-auto p-2">{list}</Command.List>
        </SearchCommand>
      </DialogContent>
    </Dialog>
  );
}
