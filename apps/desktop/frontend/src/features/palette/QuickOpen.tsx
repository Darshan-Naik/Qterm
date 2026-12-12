import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Command } from "cmdk";
import { Braces, TerminalSquare, TextSearch } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { WithTooltip } from "@/components/ui/tooltip";
import { uiStore, useUI, type SessionInfo } from "@/store/ui";
import { focusSession, isUnbound } from "@/lib/sessions";
import { AgentIcon } from "@/features/sidebar/AgentIcon";
import { openFileViewer } from "@/features/files";
import { cn } from "@/lib/utils";
import { SearchScrollback } from "../../../wailsjs/go/main/App";
import { parseGlobs, scoreText, searchPaths, splitLineSuffix } from "./fuzzy";
import { useProjectFiles, useProjectSymbols, useTextSearch } from "./quickOpenData";
import { MatchText } from "./MatchText";
import { FileResultRow } from "./FileResultRow";
import { TextResultRow } from "./TextResultRow";
import { TextSearchToolbar } from "./TextSearchToolbar";

type TerminalItem = {
  id: string;
  label: string;
  projectLabel: string;
  agent: string;
  snippet?: string;
  indexes?: number[];
  score: number;
};

const MAX_FILES = 50;
const MAX_FILES_EMPTY = 30;
const MAX_SYMBOLS = 80;
const MAX_TERMINALS_WITH_QUERY = 8;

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
 * Cmd-P: files by fuzzy name (add `:line` to open at a line), `#` for
 * symbols, `?` for text in files. Terminals match by name and output too.
 * The query and results stay between opens; each open refreshes behind them.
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
  const projectName = projects.find((p) => p.id === projectId)?.name ?? "";

  const { files, loading: filesLoading } = useProjectFiles(projectId, open);
  const { symbols, loading: symbolsLoading } = useProjectSymbols(projectId, open && symbolMode);
  const textOpts = useMemo(
    () => ({ caseSensitive, wholeWord, include: parseGlobs(include), exclude: parseGlobs(exclude) }),
    [caseSensitive, wholeWord, include, exclude],
  );
  const text = useTextSearch(projectId, body, textOpts, open && textMode);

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

  const fileHits = useMemo(
    () => (fileMode ? searchPaths(fileQuery, files, fileQuery.trim() ? MAX_FILES : MAX_FILES_EMPTY) : []),
    [fileMode, fileQuery, files],
  );

  const terminals = useMemo(() => {
    if (!fileMode) return [];
    const query = deferredBody.trim();
    const out: TerminalItem[] = [];
    for (const s of sessions as SessionInfo[]) {
      const project = !isUnbound(s.projectId) ? projects.find((p) => p.id === s.projectId) : undefined;
      const projectLabel = project?.name || "Home";
      const snippet = contentHits[s.id];
      const hit = query ? scoreText(query, s.name) : { score: 0, indexes: [] };
      const where = query && !hit ? scoreText(query, `${projectLabel} ${s.cwd}`) : null;
      if (query && !hit && !where && !snippet) continue;
      out.push({
        id: s.id,
        label: s.name,
        projectLabel,
        agent: sessionAgents[s.id] || "",
        snippet,
        indexes: hit?.indexes,
        score: hit ? hit.score + 10 : (where?.score ?? 0),
      });
    }
    if (!query) return out;
    out.sort((a, b) => b.score - a.score);
    return out.slice(0, MAX_TERMINALS_WITH_QUERY);
  }, [fileMode, deferredBody, sessions, projects, sessionAgents, contentHits]);

  const symbolHits = useMemo(() => {
    if (!symbolMode) return [];
    const query = deferredBody.trim();
    if (!query) return symbols.slice(0, MAX_SYMBOLS).map((symbol) => ({ symbol, indexes: undefined as number[] | undefined }));
    const ranked: { symbol: (typeof symbols)[number]; indexes: number[]; score: number }[] = [];
    for (const symbol of symbols) {
      const m = scoreText(query, symbol.name || "");
      if (m) ranked.push({ symbol, indexes: m.indexes, score: m.score - (symbol.name?.length || 0) * 0.01 });
    }
    ranked.sort((a, b) => b.score - a.score);
    return ranked.slice(0, MAX_SYMBOLS);
  }, [symbolMode, deferredBody, symbols]);

  const close = () => uiStore.set({ quickOpen: false });

  const openFile = (path: string, line?: number) => {
    if (!projectId) return;
    close();
    openFileViewer({ projectId, path, revealLine: line, revealToken: line ? Date.now() : undefined });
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
      ? ""
      : `${symbolHits.length}`
    : textMode
      ? text.tooShort || (text.loading && text.matches.length === 0)
        ? ""
        : `${text.matches.length}`
      : files.length && fileQuery.trim()
        ? `${fileHits.length}/${files.length}`
        : "";

  let list: ReactNode;
  if (symbolMode) {
    list =
      symbolHits.length === 0 ? (
        <div className={emptyClass}>{symbolsLoading ? "Indexing symbols…" : "No symbols"}</div>
      ) : (
        <Command.Group heading="Symbols" className={groupClass}>
          {symbolHits.map(({ symbol, indexes }, i) => (
            <Command.Item
              key={`${symbol.path}:${symbol.line}:${symbol.name}:${i}`}
              value={`s:${symbol.path}:${symbol.line}:${symbol.name}:${i}`}
              onSelect={() => openFile(symbol.path, Number(symbol.line) || 1)}
              className={itemClass}
            >
              <Braces className="size-4 shrink-0 opacity-50" />
              <span className="min-w-0 flex-1">
                <span className="block truncate">
                  <MatchText text={symbol.name || ""} indexes={indexes} />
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
    const filesGroup =
      fileHits.length > 0 ? (
        <Command.Group key="files" heading={projectName ? `Files in ${projectName}` : "Files"} className={groupClass}>
          {fileHits.map((hit) => (
            <Command.Item
              key={hit.item}
              value={`f:${hit.item}`}
              onSelect={() => openFile(hit.item, fileLine)}
              className={itemClass}
            >
              <FileResultRow path={hit.item} indexes={hit.indexes} />
            </Command.Item>
          ))}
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
                  <span className="ml-2 text-[11.5px] text-muted-foreground">{item.projectLabel}</span>
                </span>
                {item.snippet ? (
                  <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{item.snippet}</span>
                ) : null}
              </span>
            </Command.Item>
          ))}
        </Command.Group>
      ) : null;
    if (!filesGroup && !terminalsGroup) {
      list = (
        <div className={emptyClass}>
          {filesLoading && files.length === 0 ? "Indexing files…" : "No matches"}
        </div>
      );
    } else {
      // Typing is mostly for files; with nothing typed, terminals come first.
      list = fileQuery.trim() ? [filesGroup, terminalsGroup] : [terminalsGroup, filesGroup];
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
        <Command className="flex min-h-0 max-h-full flex-col overflow-hidden bg-popover" label="Quick open" shouldFilter={false}>
          <div className="flex shrink-0 items-center gap-2 pr-2.5">
            <Command.Input
              ref={inputRef}
              value={q}
              onValueChange={setQ}
              placeholder={placeholder}
              className="h-11 min-w-0 flex-1 bg-transparent px-4 text-[13px] outline-none placeholder:text-muted-foreground"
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
              include={include}
              exclude={exclude}
              onToggleCase={() => setCaseSensitive((v) => !v)}
              onToggleWord={() => setWholeWord((v) => !v)}
              onInclude={setInclude}
              onExclude={setExclude}
            />
          ) : null}
          <div className="mx-3 h-px shrink-0 bg-secondary" />
          <Command.List className="min-h-0 flex-1 overflow-auto p-2">{list}</Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
