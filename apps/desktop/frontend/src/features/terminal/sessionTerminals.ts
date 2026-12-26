/**
 * Long-lived xterm instances with minimal state manipulation.
 *
 * Follows VS Code and Hyper terminal patterns:
 * - Terminal elements are preserved across mount/unmount (no destroy on tab switch)
 * - PTY data flows directly through without filtering
 * - No terminal state manipulation during normal operation
 * - Scrollback restore is simple write + flush pending data
 */

import { IS_MAC } from "@/lib/platform";
import { Terminal, type ILinkHandler, type IMarker, type ITheme } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { SearchAddon, type ISearchOptions } from "@xterm/addon-search";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { Call } from "@wailsio/runtime";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { GetScrollback, ResizeSession, WriteSession, WriteSessionBytes } from "../../../wailsjs/go/main/App";
import { isAppShortcut } from "@/app/appShortcuts";
import { keywordExpandPayload, snippetsFor } from "@/lib/snippets";
import { isRootDark, subscribeRootAttrs } from "@/lib/rootAttrs";
import { uiStore } from "@/store/ui";
import { TERMINAL_FONT_FAMILY_DEFAULT } from "@/store/defaults";
import {
  getActiveExtensionTheme,
  getContributedFonts,
  subscribeExtensionFonts,
  subscribeExtensionTheme,
  whenExtensionThemeStyled,
} from "@/features/extensions/themes";
import { terminalFontFor } from "@/features/extensions/themeTokens";
import { openTerminalLink } from "@/features/terminal/openTerminalLink";
import { registerFileLinks } from "@/features/terminal/fileLinkProvider";
import { acquireGpuRenderer, releaseGpuRenderer } from "@/features/terminal/gpuRenderer";
import { SESSION_LINK_IN_TEXT } from "@/features/terminal/terminalLink";

const textEncoder = new TextEncoder();

function b64encode(u8: Uint8Array) {
  const CHUNK = 0x8000;
  let s = "";
  for (let i = 0; i < u8.length; i += CHUNK) {
    s += String.fromCharCode(...u8.subarray(i, i + CHUNK));
  }
  return btoa(s);
}

function b64decode(b64: string) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function cssColor(name: string, fallback: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

// xterm colours an extension theme's `terminal` map may set, as --terminal-<key>.
const TERMINAL_THEME_KEYS = [
  "background", "foreground", "cursor", "cursorAccent", "selectionBackground", "selectionForeground",
  "black", "red", "green", "yellow", "blue", "magenta", "cyan", "white",
  "brightBlack", "brightRed", "brightGreen", "brightYellow", "brightBlue", "brightMagenta", "brightCyan", "brightWhite",
] as const;

/** Terminal theme pulled from app CSS tokens so the pane blends with the chrome. */
export function terminalThemeFromCss(): ITheme {
  const theme = baseTerminalTheme();
  const style = getComputedStyle(document.documentElement);
  for (const key of TERMINAL_THEME_KEYS) {
    const v = style.getPropertyValue(`--terminal-${key}`).trim();
    if (v) theme[key] = v;
  }
  return theme;
}

function baseTerminalTheme(): ITheme {
  const fg = cssColor("--muted-foreground", "#a1a1a1");
  const bg = cssColor("--panel", cssColor("--background", "#252525"));
  return {
    background: bg,
    foreground: cssColor("--foreground", "#fafafa"),
    cursor: cssColor("--primary", "#7c6cf0"),
    cursorAccent: cssColor("--primary-foreground", "#fafafa"),
    selectionBackground: cssColor("--accent", "#3a3480"),
    selectionForeground: cssColor("--accent-foreground", "#fafafa"),
    // Hairline scrollbar (xterm custom slider — not native CSS scrollbar).
    scrollbarSliderBackground: colorWithAlpha(fg, 0.28),
    scrollbarSliderHoverBackground: colorWithAlpha(fg, 0.45),
    scrollbarSliderActiveBackground: colorWithAlpha(fg, 0.6),
    overviewRulerBorder: bg,
  };
}

function colorWithAlpha(color: string, alpha: number): string {
  const c = color.trim();
  if (c.startsWith("oklch(") || c.startsWith("rgb(") || c.startsWith("hsl(")) {
    // Wrap via color-mix so we don't have to parse every CSS color space.
    return `color-mix(in oklab, ${c} ${Math.round(alpha * 100)}%, transparent)`;
  }
  if (c.startsWith("#") && (c.length === 7 || c.length === 4)) {
    const hex =
      c.length === 4
        ? `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`
        : c;
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  return c;
}

function lineBeforeCursor(term: Terminal): string | null {
  if (term.buffer.active !== term.buffer.normal) return null;
  const buf = term.buffer.active;
  const line = buf.getLine(buf.baseY + buf.cursorY);
  if (!line) return "";
  return line.translateToString(false).slice(0, Math.max(0, buf.cursorX));
}

/** Enter expands a snippet keyword. Off the PTY read path. Normal buffer only. */
function tryExpandSnippetKeyword(term: Terminal, sessionId: string): boolean {
  const snippets = uiStore.get().snippets;
  if (snippets.length === 0) return false;
  const line = lineBeforeCursor(term);
  if (line == null) return false;
  const sessions = uiStore.get().sessions;
  let cwd: string | undefined;
  let projectId: string | undefined;
  for (let i = 0; i < sessions.length; i++) {
    if (sessions[i].id === sessionId) {
      cwd = sessions[i].cwd;
      projectId = sessions[i].projectId;
      break;
    }
  }
  const payload = keywordExpandPayload(line, snippetsFor(snippets, projectId), cwd);
  if (!payload) return false;
  void WriteSession(sessionId, payload);
  return true;
}

type Pending = { data: string; seq: number };

type Entry = {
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

/**
 * Forward xterm→PTY bytes.
 *
 * Following VS Code and Hyper's approach: forward all data directly without filtering.
 * Mouse events are handled naturally by xterm.js. Only block during scrollback seed
 * (display-only writes) to prevent replayed sequences from feeding the live PTY.
 */
function bindPtyWriters(entry: Entry, sessionId: string) {
  entry.dataDisposable.dispose();
  entry.binaryDisposable.dispose();

  entry.dataDisposable = entry.term.onData((data) => {
    // During seed, don't forward anything to PTY. An exited shell has none.
    if (entry.seeding || entry.exited) return;
    const bytes = textEncoder.encode(data);
    void WriteSessionBytes(sessionId, b64encode(bytes));
  });

  entry.binaryDisposable = entry.term.onBinary((data) => {
    // During seed, don't forward anything to PTY. An exited shell has none.
    if (entry.seeding || entry.exited) return;
    const bytes = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++) bytes[i] = data.charCodeAt(i) & 0xff;
    void WriteSessionBytes(sessionId, b64encode(bytes));
  });
}

/**
 * Bind PTY writers. Called after term.open() and after term.reset().
 */
function ensurePtyWriters(entry: Entry, sessionId: string) {
  bindPtyWriters(entry, sessionId);
}

const entries = new Map<string, Entry>();
type FindResultCb = (ev: { resultIndex: number; resultCount: number }) => void;
interface PendingFindListener {
  cb: FindResultCb;
  sub?: { dispose(): void };
}

const pendingFindListeners = new Map<string, Set<PendingFindListener>>();
const exitListeners = new Map<string, Set<(exited: boolean) => void>>();
const scrollUpListeners = new Map<string, Set<(scrolledUp: boolean) => void>>();
let listening = false;

function notifyExitState(sessionId: string, exited: boolean) {
  const set = exitListeners.get(sessionId);
  if (!set) return;
  for (const cb of set) cb(exited);
}

function computeScrolledUp(term: Terminal): boolean {
  const buf = term.buffer.active;
  if (buf !== term.buffer.normal) return false;
  return buf.viewportY < buf.baseY;
}

function syncScrolledUp(sessionId: string, entry: Entry) {
  const next = computeScrolledUp(entry.term);
  if (next === entry.scrolledUp) return;
  entry.scrolledUp = next;
  const set = scrollUpListeners.get(sessionId);
  if (!set) return;
  for (const cb of set) cb(next);
}

const MAX_MARKS = 80;

function installOsc133(entry: Entry) {
  entry.osc133.dispose();
  for (const m of entry.commandMarks) m.dispose();
  entry.commandMarks = [];
  entry.commandMarkIdx = 0;
  entry.osc133 = entry.term.parser.registerOscHandler(133, (data) => {
    if (data.charAt(0) === "A") {
      const marker = entry.term.registerMarker(0);
      // A prompt drawn twice in place is still one stop.
      if (marker && marker.line === entry.commandMarks.at(-1)?.line) marker.dispose();
      else if (marker) {
        entry.commandMarks.push(marker);
        if (entry.commandMarks.length > MAX_MARKS) entry.commandMarks.shift()?.dispose();
        entry.commandMarkIdx = entry.commandMarks.length - 1;
      }
    }
    return true;
  });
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

/**
 * Write PTY data to terminal.
 *
 * Following VS Code's approach: just write the data directly, no mode clearing.
 * Let xterm.js and the application handle terminal state naturally.
 */
function applyChunk(entry: Entry, data: string, seq: number) {
  if (seq && seq <= entry.appliedSeq) return;
  entry.term.write(b64decode(data));
  if (seq) entry.appliedSeq = seq;
}

function ensureListeners() {
  if (listening) return;
  listening = true;
  (EventsOn as any)("pty:data", (payload: { sessionId: string; data: string; seq?: number }) => {
    const entry = entries.get(payload.sessionId);
    if (!entry) return;
    if (entry.exited) {
      entry.exited = false;
      notifyExitState(payload.sessionId, false);
    }
    const seq = Number(payload.seq || 0);
    if (entry.seeding) {
      entry.pending.push({ data: payload.data, seq });
      return;
    }
    applyChunk(entry, payload.data, seq);
  });
  (EventsOn as any)("pty:exit", (payload: { sessionId: string; code?: number }) => {
    const entry = entries.get(payload.sessionId);
    if (!entry || entry.exited || entry.restarting) return;
    entry.exited = true;
    const code = payload.code ? `: ${payload.code}` : "";
    entry.term.write(`\r\n\x1b[2m[process exited${code}]\x1b[0m\r\n`);
    notifyExitState(payload.sessionId, true);
  });
}

let holder: HTMLDivElement | null = null;

/**
 * Where terminals wait while no pane shows them. Off-screen but laid out:
 * they keep receiving output, and xterm measures its cells from the DOM, so
 * `display: none` or no parent at all would leave it with none to show.
 */
function parkingHolder(): HTMLDivElement {
  if (holder) return holder;
  holder = document.createElement("div");
  holder.setAttribute("aria-hidden", "true");
  holder.style.cssText = "position:fixed;left:-99999px;top:0;width:800px;height:600px;overflow:hidden;pointer-events:none;";
  document.body.appendChild(holder);
  return holder;
}

/** On screen, so its size is the pane's and not the holder's. */
function isShown(entry: Entry): boolean {
  const el = entry.term.element;
  return Boolean(el?.isConnected) && el?.parentElement !== holder;
}

/** Where a session's relative paths are resolved: its folder, else its project's. */
function sessionCwd(sessionId: string): string {
  const { sessions, projects } = uiStore.get();
  const session = sessions.find((s) => s.id === sessionId);
  if (!session) return "";
  return session.cwd || projects.find((p) => p.id === session.projectId)?.path || "";
}

export function getOrCreateTerminal(sessionId: string, opts: { fontSize: number }): Entry {
  ensureListeners();
  let entry = entries.get(sessionId);
  if (entry) return entry;

  let hoveredLink: string | null = null;
  const setHoveredLink = (uri: string | null) => {
    hoveredLink = uri;
    const cur = entries.get(sessionId);
    if (cur) cur.hoveredLink = uri;
  };
  const linkHandler: ILinkHandler = {
    activate(event, text) {
      openTerminalLink(event, text);
    },
    hover(_event, text) {
      setHoveredLink(text);
    },
    leave() {
      setHoveredLink(null);
    },
    allowNonHttpProtocols: true,
  };

  const term = new Terminal({
    cursorBlink: true,
    fontFamily: terminalFont,
    fontSize: opts.fontSize,
    fontWeight: "400",
    lineHeight: 1.35,
    theme: terminalThemeFromCss(),
    allowProposedApi: true,
    scrollback: 5000,
    macOptionIsMeta: true,
    // OSC 8 hyperlinks (Claude/file URLs). window.open is a no-op in Wails.
    linkHandler,
    // Drives custom scrollbar width (defaults to 14px — looks bulky).
    overviewRuler: { width: 4 },
  });
  const fit = new FitAddon();
  term.loadAddon(fit);
  const search = new SearchAddon();
  term.loadAddon(search);
  const linkHover = {
    hover(_event: MouseEvent, uri: string) {
      setHoveredLink(uri);
    },
    leave() {
      setHoveredLink(null);
    },
  };
  const links = [
    new WebLinksAddon(openTerminalLink, linkHover),
    new WebLinksAddon(openTerminalLink, { ...linkHover, urlRegex: SESSION_LINK_IN_TEXT }),
  ];
  for (const addon of links) term.loadAddon(addon);
  // Paths in output open in the viewer. Resolved on hover, not per chunk.
  const fileLinks = registerFileLinks(term, () => sessionCwd(sessionId), setHoveredLink);
  // Handle native terminal chords (⌘C copy selection, ⌘A select all, ⌘K clear)
  // and let app chords (⌘P, …) skip xterm so the window handler can run.
  term.attachCustomKeyEventHandler((ev) => {
    if (ev.type !== "keydown") return true;
    const key = ev.key.toLowerCase();
    const copyCombo = IS_MAC
      ? ev.metaKey && !ev.ctrlKey && !ev.altKey && !ev.shiftKey
      : ev.ctrlKey && ev.shiftKey && !ev.metaKey && !ev.altKey;
    if (copyCombo && key === "c" && term.hasSelection()) {
      const text = term.getSelection();
      if (text) void navigator.clipboard?.writeText(text);
      term.clearSelection();
      ev.preventDefault();
      return false;
    }
    if (IS_MAC && ev.metaKey && !ev.ctrlKey && !ev.altKey && !ev.shiftKey && key === "a") {
      term.selectAll();
      ev.preventDefault();
      return false;
    }
    if (ev.metaKey && !ev.ctrlKey && !ev.altKey && !ev.shiftKey && key === "k") {
      term.clear();
      ev.preventDefault();
      ev.stopPropagation();
      return false;
    }
    if (isAppShortcut(ev)) return false;
    if (ev.key === "Enter" && !ev.metaKey && !ev.ctrlKey && !ev.altKey && tryExpandSnippetKeyword(term, sessionId)) {
      return false;
    }
    return true;
  });

  const noop = { dispose() {} };
  entry = {
    term,
    fit,
    search,
    links,
    fileLinks,
    appliedSeq: 0,
    seeding: true,
    exited: false,
    restarting: false,
    scrolledUp: false,
    hoveredLink,
    pending: [],
    dataDisposable: noop,
    binaryDisposable: noop,
    osc133: noop,
    scrollDisposables: [],
    commandMarks: [],
    commandMarkIdx: -1,
    fitRaf: 0,
  };
  const onScrollChange = () => syncScrolledUp(sessionId, entry!);
  entry.scrollDisposables = [
    term.onScroll(onScrollChange),
    term.onWriteParsed(onScrollChange),
    term.onLineFeed(onScrollChange),
    term.buffer.onBufferChange(onScrollChange),
  ];
  ensurePtyWriters(entry, sessionId);
  installOsc133(entry);
  entries.set(sessionId, entry);
  const queued = pendingFindListeners.get(sessionId);
  if (queued) {
    for (const item of queued) {
      item.sub = entry.search.onDidChangeResults(item.cb);
    }
    pendingFindListeners.delete(sessionId);
  }

  // Restore scrollback asynchronously
  // Following VS Code/Hyper: simple write without state manipulation
  void (async () => {
    try {
      const snap = (await GetScrollback(sessionId)) as { data?: string; seq?: number };
      const cur = entries.get(sessionId);
      if (!cur) return;
      const seq = Number(snap?.seq || 0);

      // Reset parser state so incomplete sequences from prior session
      // don't corrupt the restore
      cur.term.reset();
      ensurePtyWriters(cur, sessionId);
      installOsc133(cur);

      const finishSeed = () => {
        cur.appliedSeq = Math.max(cur.appliedSeq, seq);
        cur.seeding = false;
        // Flush any PTY data that arrived during restore
        const pending = cur.pending;
        cur.pending = [];
        for (const p of pending) applyChunk(cur, p.data, p.seq);
        // Scroll to bottom so user sees the prompt
        cur.term.scrollToBottom();
        syncScrolledUp(sessionId, cur);
      };

      if (snap?.data) {
        const bytes = b64decode(snap.data);
        if (bytes.length) {
          // Write scrollback, then finish
          cur.term.write(bytes, finishSeed);
          return;
        }
      }
      finishSeed();
    } catch {
      // On error, just finish seeding so terminal is usable
      const cur = entries.get(sessionId);
      if (!cur) return;
      cur.seeding = false;
      const pending = cur.pending;
      cur.pending = [];
      for (const p of pending) applyChunk(cur, p.data, p.seq);
      cur.term.scrollToBottom();
      syncScrolledUp(sessionId, cur);
    }
  })();

  return entry;
}

/**
 * Attach terminal to a DOM host element.
 *
 * Following VS Code and Hyper's approach:
 * 1. Terminal element is preserved across mount/unmount cycles (Hyper pattern)
 * 2. Tab switching just moves the DOM element without altering terminal state
 * 3. No terminal state manipulation during attach (VS Code pattern)
 *
 * This ensures TUI apps (Claude CLI, vim, etc.) continue working correctly
 * when switching tabs or reloading the window.
 */
export function attachTerminal(sessionId: string, host: HTMLElement, opts: { fontSize: number }) {
  const entry = getOrCreateTerminal(sessionId, opts);
  const { term, fit } = entry;

  // First time: open the terminal in the DOM
  if (!term.element) {
    term.open(host);
  } else if (term.element.parentElement !== host) {
    // Tab switch: just move the element (Hyper pattern)
    // Do NOT touch terminal state - TUI apps depend on it being preserved
    host.appendChild(term.element);
  }

  // Ensure PTY writers are connected (idempotent)
  ensurePtyWriters(entry, sessionId);

  // Apply visual settings only (theme/font/ruler)
  term.options.theme = terminalThemeFromCss();
  term.options.fontSize = opts.fontSize;
  term.options.overviewRuler = { width: 4 };

  // Fit to container size after layout settles
  if (entry.fitRaf) cancelAnimationFrame(entry.fitRaf);
  entry.fitRaf = requestAnimationFrame(() => {
    entry.fitRaf = 0;
    if (!term.element || term.element.parentElement !== host) return;
    fit.fit();
    syncScrolledUp(sessionId, entry);
    void ResizeSession(sessionId, term.cols, term.rows);
    void acquireGpuRenderer(sessionId, term);
  });

  return entry;
}

export function updateTerminalFontSize(sessionId: string, fontSize: number) {
  const entry = entries.get(sessionId);
  if (!entry) return;
  if (entry.term.options.fontSize === fontSize) return;
  entry.term.options.fontSize = fontSize;
  entry.fit.fit();
  void ResizeSession(sessionId, entry.term.cols, entry.term.rows);
}

export function detachTerminal(sessionId: string, host: HTMLElement) {
  const entry = entries.get(sessionId);
  if (!entry) return;
  if (entry.fitRaf) {
    cancelAnimationFrame(entry.fitRaf);
    entry.fitRaf = 0;
  }
  // Another pane may have taken it already.
  if (entry.term.element?.parentElement !== host) return;
  parkingHolder().appendChild(entry.term.element);
  entry.search.clearDecorations();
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

/** Respawn the underlying PTY for a session and re-sync dimensions and focus. */
export async function restartTerminal(sessionId: string): Promise<void> {
  const entry = entries.get(sessionId);
  const wasExited = entry?.exited ?? false;
  if (entry) {
    entry.term.write("\r\n\x1b[2m[restarting…]\x1b[0m\r\n");
    entry.exited = false;
    entry.restarting = true;
    entry.appliedSeq = 0;
    notifyExitState(sessionId, false);
  }
  try {
    await Call.ByName("main.App.RestartSession", sessionId);
    if (entry) entry.restarting = false;
  } catch (err) {
    if (entry) entry.restarting = false;
    const cur = entries.get(sessionId);
    if (cur && wasExited) {
      cur.exited = true;
      notifyExitState(sessionId, true);
    }
    throw err;
  }
  const cur = entries.get(sessionId);
  if (!cur) return;
  ensurePtyWriters(cur, sessionId);
  if (isShown(cur)) cur.fit.fit();
  if (cur.term.cols > 0 && cur.term.rows > 0) {
    void ResizeSession(sessionId, cur.term.cols, cur.term.rows);
  }
  cur.term.scrollToBottom();
  syncScrolledUp(sessionId, cur);
  cur.term.focus();
}

function refreshAllTerminalThemes() {
  const theme = terminalThemeFromCss();
  for (const entry of entries.values()) {
    entry.term.options.theme = theme;
    entry.term.options.overviewRuler = { width: 4 };
  }
}

// ── Terminal font ───────────────────────────────────────────────────────────
// An extension theme's terminal font, else one an extension sets on its own,
// else ours. xterm measures its cells once per font, so a font a theme's
// stylesheet or font files bring is loaded before it is put on; until then
// the terminals keep the one they have.

function wantedTerminalFont(): string {
  return terminalFontFor(getActiveExtensionTheme()?.fonts, getContributedFonts().fonts, TERMINAL_FONT_FAMILY_DEFAULT);
}

let terminalFont = TERMINAL_FONT_FAMILY_DEFAULT;

function putTerminalFont(font: string) {
  if (font === terminalFont || wantedTerminalFont() !== font) return;
  terminalFont = font;
  for (const [sessionId, entry] of entries) {
    entry.term.options.fontFamily = font;
    // Parked terminals are fitted when they are attached again.
    if (!isShown(entry)) continue;
    try {
      entry.fit.fit();
      void ResizeSession(sessionId, entry.term.cols, entry.term.rows);
    } catch {
      // detached mid-change: the next attach fits it
    }
  }
}

function syncTerminalFont() {
  const font = wantedTerminalFont();
  if (font === TERMINAL_FONT_FAMILY_DEFAULT) return putTerminalFont(font);
  void whenExtensionThemeStyled()
    .then(() => document.fonts.load(`13px ${font}`))
    .catch(() => undefined)
    .then(() => putTerminalFont(font));
}

// The class on <html> says which theme is drawn, also when the Mac turns dark
// by itself. Attributes that change no colour are let through without work.
let drawnTheme = document.documentElement.className;
subscribeRootAttrs(() => {
  const next = document.documentElement.className;
  if (next === drawnTheme) return;
  drawnTheme = next;
  refreshAllTerminalThemes();
});

// A theme's colours change the chrome the terminal blends into, too.
subscribeExtensionTheme(() => {
  requestAnimationFrame(() => refreshAllTerminalThemes());
  syncTerminalFont();
});
subscribeExtensionFonts(syncTerminalFont);

/** Find next/previous match in a session's live xterm buffer. */
export function findInSession(
  sessionId: string,
  term: string,
  direction: "next" | "prev",
  incremental = false
): boolean {
  const entry = entries.get(sessionId);
  if (!entry || !term) {
    entry?.search.clearDecorations();
    return false;
  }
  const opts: ISearchOptions = {
    caseSensitive: false,
    incremental,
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
