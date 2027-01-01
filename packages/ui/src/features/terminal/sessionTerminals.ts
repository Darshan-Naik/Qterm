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
import { Terminal, type ILinkHandler, type ITerminalOptions, type ITheme } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { SearchAddon } from "@xterm/addon-search";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { Call } from "@/engine/runtime";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import { GetScrollback, ResizeSession, WriteSession, WriteSessionBytes } from "../../../wailsjs/go/main/App";
import { isAppShortcut } from "@/app/appShortcuts";
import type { WarmUpPiece } from "@/app/warmUpSchedule";
import { keywordExpandPayload, snippetsFor } from "@/lib/snippets";
import { subscribeRootAttrs } from "@/lib/rootAttrs";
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
import { acquireGpuRenderer } from "@/features/terminal/gpuRenderer";
import { SESSION_LINK_IN_TEXT } from "@/features/terminal/terminalLink";
import { sessionsOnMachine } from "@/lib/machines";
import { createInputQueue } from "@/features/terminal/inputQueue";
import { entries, notifyExitState, pendingFindListeners, syncScrolledUp, type Entry } from "@/features/terminal/terminalEntries";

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
  if (entries.get(sessionId)?.exited) return false;
  void WriteSession(sessionId, payload).catch(() => {});
  return true;
}

// Two calls under way at once can land the wrong way round.
const typed = createInputQueue((sessionId, bytes) => WriteSessionBytes(sessionId, b64encode(bytes)));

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
    typed.send(sessionId, bytes);
  });

  entry.binaryDisposable = entry.term.onBinary((data) => {
    // During seed, don't forward anything to PTY. An exited shell has none.
    if (entry.seeding || entry.exited) return;
    const bytes = new Uint8Array(data.length);
    for (let i = 0; i < data.length; i++) bytes[i] = data.charCodeAt(i) & 0xff;
    typed.send(sessionId, bytes);
  });
}

/**
 * Bind PTY writers. Called after term.open() and after term.reset().
 */
function ensurePtyWriters(entry: Entry, sessionId: string) {
  bindPtyWriters(entry, sessionId);
}

let listening = false;

/** Reads a terminal's output again. Its count may have started over with the host. */
function rereadOutput(sessionId: string, entry: Entry) {
  entry.appliedSeq = 0;
  void restoreScrollback(sessionId, entry);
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
  // The link to its machine was too slow to keep up, or was lost for a while.
  (EventsOn as any)("pty:behind", (payload: { sessionId: string }) => {
    const entry = entries.get(payload.sessionId);
    if (entry && !entry.seeding) rereadOutput(payload.sessionId, entry);
  });
  EventsOn("machine:back", (machineId: string) => {
    for (const id of sessionsOnMachine(machineId)) {
      const entry = entries.get(id);
      if (!entry || entry.seeding) continue;
      rereadOutput(id, entry);
      // Its host may have started over, with terminals of no size in particular.
      resizeTerminalPty(id, entry.term.cols, entry.term.rows);
    }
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

/**
 * Shows a session's output as it is kept: when its terminal is made, and again
 * when some of it was missed. What was typed on top meanwhile waits its turn.
 */
async function restoreScrollback(sessionId: string, entry: Entry) {
  entry.seeding = true;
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

function terminalLook(fontSize: number): ITerminalOptions {
  return {
    fontFamily: terminalFont,
    fontSize,
    fontWeight: "400",
    lineHeight: 1.35,
    theme: terminalThemeFromCss(),
    // Drives custom scrollbar width (defaults to 14px, which looks bulky).
    overviewRuler: { width: 4 },
  };
}

/**
 * A terminal nobody sees, made, drawn on the GPU and dropped, in pieces, so the
 * first real one doesn't pay for all that is only done once. It has no session
 * and no shell, and nothing of it stays in the page.
 */
export function terminalWarmUp(fontSize: number): { pieces: WarmUpPiece[]; dispose: () => void } {
  let term: Terminal | null = null;
  const host = document.createElement("div");
  host.inert = true;
  const dispose = () => {
    term?.dispose();
    term = null;
    host.remove();
  };
  return {
    pieces: [
      () => {
        // A real one has paid for it already.
        if (entries.size > 0) return;
        parkingHolder().appendChild(host);
        term = new Terminal({ ...terminalLook(fontSize), allowProposedApi: true, cols: 100, rows: 30 });
        term.open(host);
      },
      async () => {
        const mod = term && (await import("@xterm/addon-webgl"));
        if (!mod || !term) return;
        try {
          term.loadAddon(new mod.WebglAddon());
          term.write("$ \x1b[1;32mready\x1b[0m");
        } catch {
          // No WebGL2 here: there is nothing of it to warm.
        }
      },
      dispose,
    ],
    dispose,
  };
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
      openTerminalLink(event, text, sessionId);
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
    ...terminalLook(opts.fontSize),
    cursorBlink: true,
    allowProposedApi: true,
    scrollback: 5000,
    macOptionIsMeta: true,
    // OSC 8 hyperlinks (Claude/file URLs). window.open is a no-op in Wails.
    linkHandler,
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
  const openLink = (event: MouseEvent, uri: string) => openTerminalLink(event, uri, sessionId);
  const links = [
    new WebLinksAddon(openLink, linkHover),
    new WebLinksAddon(openLink, { ...linkHover, urlRegex: SESSION_LINK_IN_TEXT }),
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

  void restoreScrollback(sessionId, entry);

  return entry;
}

/** Best-effort PTY resize: a session tearing down may already be gone. */
export function resizeTerminalPty(sessionId: string, cols: number, rows: number) {
  if (cols <= 0 || rows <= 0) return;
  void ResizeSession(sessionId, cols, rows).catch(() => {});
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
    if (!entry.exited) resizeTerminalPty(sessionId, term.cols, term.rows);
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
  if (!entry.exited) resizeTerminalPty(sessionId, entry.term.cols, entry.term.rows);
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
  if (!cur.exited && cur.term.cols > 0 && cur.term.rows > 0) {
    resizeTerminalPty(sessionId, cur.term.cols, cur.term.rows);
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
      if (!entry.exited) resizeTerminalPty(sessionId, entry.term.cols, entry.term.rows);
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

