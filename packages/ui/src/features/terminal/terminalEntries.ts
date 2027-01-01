import type { FitAddon } from "@xterm/addon-fit";
import type { ISearchOptions, SearchAddon } from "@xterm/addon-search";
import type { WebLinksAddon } from "@xterm/addon-web-links";
import type { IMarker, Terminal } from "@xterm/xterm";
import { isRootDark } from "@/lib/rootAttrs";
import { releaseGpuRenderer } from "./gpuRenderer";

// The terminals this window has, and what can be done to one without making
// one. Apart from sessionTerminals, which makes them, so that what only types
// into a terminal or lets go of it doesn't bring xterm into the small windows:
// import only its types here.

export type Pending = { data: string; seq: number };

export type Entry = {
  term: Terminal;
  fit: FitAddon;
  search: SearchAddon;
  links: WebLinksAddon[];
  fileLinks: { dispose: () => void };
  appliedSeq: number;
  seeding: boolean;
  exited: boolean;
  /** The old shell is being swapped for a new one: its exit isn't news. */
  restarting: boolean;
  scrolledUp: boolean;
  hoveredLink: string | null;
  pending: Pending[];
  dataDisposable: { dispose: () => void };
  binaryDisposable: { dispose: () => void };
  osc133: { dispose: () => void };
  scrollDisposables: Array<{ dispose: () => void }>;
  commandMarks: IMarker[];
  commandMarkIdx: number;
  fitRaf: number;
};

/** One per session. Only sessionTerminals adds to it. */
export const entries = new Map<string, Entry>();
type FindResultCb = (ev: { resultIndex: number; resultCount: number }) => void;
interface PendingFindListener {
  cb: FindResultCb;
  sub?: { dispose(): void };
}

export const pendingFindListeners = new Map<string, Set<PendingFindListener>>();
const exitListeners = new Map<string, Set<(exited: boolean) => void>>();
const scrollUpListeners = new Map<string, Set<(scrolledUp: boolean) => void>>();

export function notifyExitState(sessionId: string, exited: boolean) {
  const set = exitListeners.get(sessionId);
  if (!set) return;
  for (const cb of set) cb(exited);
}

function computeScrolledUp(term: Terminal): boolean {
  const buf = term.buffer.active;
  if (buf !== term.buffer.normal) return false;
  return buf.viewportY < buf.baseY;
}

export function syncScrolledUp(sessionId: string, entry: Entry) {
  const next = computeScrolledUp(entry.term);
  if (next === entry.scrolledUp) return;
  entry.scrolledUp = next;
  const set = scrollUpListeners.get(sessionId);
  if (!set) return;
  for (const cb of set) cb(next);
}

const FIND_DECORATIONS_DARK: NonNullable<ISearchOptions["decorations"]> = {
  matchBackground: "#5c4b1f",
  matchBorder: "#b58900",
  matchOverviewRuler: "#b58900",
  activeMatchBackground: "#cb4b16",
  activeMatchBorder: "#ff6b2d",
  activeMatchColorOverviewRuler: "#cb4b16",
};

const FIND_DECORATIONS_LIGHT: NonNullable<ISearchOptions["decorations"]> = {
  matchBackground: "#fde68a",
  matchBorder: "#d97706",
  matchOverviewRuler: "#d97706",
  activeMatchBackground: "#fb923c",
  activeMatchBorder: "#ea580c",
  activeMatchColorOverviewRuler: "#ea580c",
};

function findDecorations(): NonNullable<ISearchOptions["decorations"]> {
  return isRootDark() ? FIND_DECORATIONS_DARK : FIND_DECORATIONS_LIGHT;
}

export function disposeSession(sessionId: string) {
  const entry = entries.get(sessionId);
  if (!entry) return;
  if (entry.fitRaf) {
    cancelAnimationFrame(entry.fitRaf);
    entry.fitRaf = 0;
  }
  releaseGpuRenderer(sessionId);
  pendingFindListeners.delete(sessionId);
  exitListeners.delete(sessionId);
  scrollUpListeners.delete(sessionId);
  for (const d of entry.scrollDisposables) d.dispose();
  entry.scrollDisposables = [];
  entry.dataDisposable.dispose();
  entry.binaryDisposable.dispose();
  entry.osc133.dispose();
  entry.search.dispose();
  for (const addon of entry.links) addon.dispose();
  entry.fileLinks.dispose();
  entry.term.dispose();
  entries.delete(sessionId);
}

export function focusTerminal(sessionId: string) {
  entries.get(sessionId)?.term.focus();
}

/**
 * Put text in the terminal as a paste: line breaks don't run it when the
 * program there understands bracketed paste. False when there is no terminal.
 */
export function pasteIntoTerminal(sessionId: string, text: string): boolean {
  const entry = entries.get(sessionId);
  if (!entry || entry.exited) return false;
  entry.term.paste(text);
  return true;
}

export function clearTerminalBuffer(sessionId: string) {
  entries.get(sessionId)?.term.clear();
}

export function hasTerminalSelection(sessionId: string): boolean {
  return entries.get(sessionId)?.term.hasSelection() ?? false;
}

export function copyTerminalSelection(sessionId: string): boolean {
  const entry = entries.get(sessionId);
  if (!entry || !entry.term.hasSelection()) return false;
  const text = entry.term.getSelection();
  if (!text) return false;
  void navigator.clipboard?.writeText(text);
  entry.term.clearSelection();
  return true;
}

export function selectAllTerminal(sessionId: string) {
  entries.get(sessionId)?.term.selectAll();
}

export function getHoveredTerminalLink(sessionId: string): string | null {
  return entries.get(sessionId)?.hoveredLink ?? null;
}

export function isTerminalExited(sessionId: string): boolean {
  return entries.get(sessionId)?.exited ?? false;
}

export function onTerminalExitState(
  sessionId: string,
  cb: (exited: boolean) => void
): () => void {
  let set = exitListeners.get(sessionId);
  if (!set) {
    set = new Set();
    exitListeners.set(sessionId, set);
  }
  set.add(cb);
  return () => {
    const current = exitListeners.get(sessionId);
    current?.delete(cb);
    if (current && current.size === 0) exitListeners.delete(sessionId);
  };
}

function isBlank({ term, exited }: Entry): boolean {
  const buf = term.buffer.active;
  if (exited || buf !== term.buffer.normal || buf.baseY > 0 || buf.cursorX > 0 || buf.cursorY > 0) return false;
  return !buf.getLine(0)?.translateToString(true);
}

/** Past this, a program that says nothing isn't starting any more. */
const STARTING_MS = 10_000;

/**
 * Tells once when a terminal has something to show. Null when it already does.
 * It listens only until then, so output costs nothing after.
 */
export function onTerminalStarted(sessionId: string, cb: () => void): (() => void) | null {
  const entry = entries.get(sessionId);
  if (!entry || !isBlank(entry)) return null;
  const stop = () => {
    window.clearTimeout(timer);
    sub.dispose();
  };
  const done = () => {
    stop();
    cb();
  };
  const timer = window.setTimeout(done, STARTING_MS);
  const sub = entry.term.onWriteParsed(() => {
    if (!isBlank(entry)) done();
  });
  return stop;
}

export function isTerminalScrolledUp(sessionId: string): boolean {
  const entry = entries.get(sessionId);
  if (!entry) return false;
  return computeScrolledUp(entry.term);
}

export function onTerminalScrolledUp(
  sessionId: string,
  cb: (scrolledUp: boolean) => void
): () => void {
  let set = scrollUpListeners.get(sessionId);
  if (!set) {
    set = new Set();
    scrollUpListeners.set(sessionId, set);
  }
  set.add(cb);
  return () => {
    const current = scrollUpListeners.get(sessionId);
    current?.delete(cb);
    if (current && current.size === 0) scrollUpListeners.delete(sessionId);
  };
}

export function scrollTerminalToBottom(sessionId: string) {
  const entry = entries.get(sessionId);
  if (!entry) return;
  entry.term.scrollToBottom();
  syncScrolledUp(sessionId, entry);
  entry.term.focus();
}

export type TerminalFindOptions = Pick<ISearchOptions, "caseSensitive" | "regex" | "incremental">;

/** Find next/previous match in a session's live xterm buffer. */
export function findInSession(
  sessionId: string,
  term: string,
  direction: "next" | "prev",
  options: TerminalFindOptions = {}
): boolean {
  const entry = entries.get(sessionId);
  // xterm throws on a pattern that isn't finished yet.
  if (!entry || !term || (options.regex && !isRegex(term))) {
    entry?.search.clearDecorations();
    return false;
  }
  const opts: ISearchOptions = {
    ...options,
    decorations: findDecorations(),
  };
  return direction === "next" ? entry.search.findNext(term, opts) : entry.search.findPrevious(term, opts);
}

export function jumpSessionCommand(sessionId: string, dir: -1 | 1): boolean {
  const entry = entries.get(sessionId);
  if (!entry) return false;
  entry.commandMarks = entry.commandMarks.filter((m) => m.line >= 0);
  if (entry.commandMarks.length === 0) return false;
  const next = Math.min(
    entry.commandMarks.length - 1,
    Math.max(0, entry.commandMarkIdx + dir),
  );
  entry.commandMarkIdx = next;
  const line = entry.commandMarks[next]?.line;
  if (line == null || line < 0) return false;
  entry.term.scrollToLine(line);
  return true;
}

function isRegex(pattern: string): boolean {
  try {
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}

export function clearSessionFind(sessionId: string) {
  entries.get(sessionId)?.search.clearDecorations();
}

export function onSessionFindResults(
  sessionId: string,
  cb: (ev: { resultIndex: number; resultCount: number }) => void
): (() => void) | undefined {
  const entry = entries.get(sessionId);
  if (entry) {
    const sub = entry.search.onDidChangeResults(cb);
    return () => sub.dispose();
  }
  let set = pendingFindListeners.get(sessionId);
  if (!set) {
    set = new Set();
    pendingFindListeners.set(sessionId, set);
  }
  const item: PendingFindListener = { cb };
  set.add(item);
  return () => {
    item.sub?.dispose();
    item.sub = undefined;
    const current = pendingFindListeners.get(sessionId);
    current?.delete(item);
    if (current && current.size === 0) pendingFindListeners.delete(sessionId);
  };
}
