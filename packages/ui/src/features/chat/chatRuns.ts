import { useSyncExternalStore } from "react";
import type { Terminal } from "@xterm/xterm";
import { EventsOn } from "../../../wailsjs/runtime/runtime";
import {
  ClearChatShellRun,
  ShowChatShellRun,
  StartChatShellRun,
  StopChatShellRun,
} from "../../../wailsjs/go/main/App";
import { errorMessage } from "@/lib/errorMessage";
import { showSessionBelow } from "@/lib/terminalPanel";
import { readTerminalTail } from "./terminalTail";

// A shell block's command runs in a real terminal kept out of sight (see
// app_shellrun.go). What it prints goes through a terminal here too, never
// drawn, so progress bars and redrawn lines read as they would on screen.

/** How the last run of one shell block is going. */
export type ChatRun = {
  runId: string | null;
  /** The end of what it has printed, as the terminal shows it. */
  output: string;
  truncated: boolean;
  running: boolean;
  exitCode: number | null;
  stopped: boolean;
  error?: string;
};

type OutputEvent = { runId: string; data: string; cols: number; rows: number };
type ExitEvent = { runId: string; exitCode: number; stopped: boolean };

/** One run's terminal. Kept by the run's id: its first output can come before we are told that id. */
type Screen = { term: Terminal; timer: number; key: string | null; exit: ExitEvent | null };

const COLS = 120;
const ROWS = 30;
const SCROLLBACK = 1000;
const READ_EVERY_MS = 120;

// Loaded with the first command run: a chat in a small window rarely runs one.
let XTerm: typeof Terminal;

const runs = new Map<string, ChatRun>();
const screens = new Map<string, Screen>();
const starting = new Set<string>();
const listeners = new Set<() => void>();
let listening = false;

function setRun(key: string, run: ChatRun | null) {
  if (run) runs.set(key, run);
  else runs.delete(key);
  for (const listener of listeners) listener();
}

function patchRun(key: string, patch: Partial<ChatRun>) {
  const run = runs.get(key);
  if (run) setRun(key, { ...run, ...patch });
}

function screenOf(runId: string): Screen {
  let screen = screens.get(runId);
  if (!screen) {
    const term = new XTerm({ cols: COLS, rows: ROWS, scrollback: SCROLLBACK, allowProposedApi: true });
    screen = { term, timer: 0, key: null, exit: null };
    screens.set(runId, screen);
  }
  return screen;
}

function dropScreen(runId: string) {
  const screen = screens.get(runId);
  if (!screen) return;
  window.clearTimeout(screen.timer);
  screen.term.dispose();
  screens.delete(runId);
}

function readScreen(screen: Screen) {
  if (!screen.key) return;
  const { text, truncated } = readTerminalTail(screen.term);
  const run = runs.get(screen.key);
  if (run && (run.output !== text || run.truncated !== truncated)) {
    patchRun(screen.key, { output: text, truncated });
  }
}

function finish(runId: string, screen: Screen) {
  // Written to the terminal last, so all it printed is in by then.
  screen.term.write("", () => {
    readScreen(screen);
    if (screen.key && screen.exit) {
      patchRun(screen.key, { running: false, exitCode: screen.exit.exitCode, stopped: screen.exit.stopped });
    }
    dropScreen(runId);
  });
}

function bytesOf(base64: string): Uint8Array {
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
}

function listen() {
  if (listening) return;
  listening = true;
  EventsOn("chat:shell-output", (ev: OutputEvent) => {
    // Every window hears of every run; this one draws only what it started.
    if (!screens.has(ev.runId) && starting.size === 0) return;
    const screen = screenOf(ev.runId);
    if (screen.term.cols !== ev.cols || screen.term.rows !== ev.rows) screen.term.resize(ev.cols, ev.rows);
    screen.term.write(bytesOf(ev.data));
    screen.timer ||= window.setTimeout(() => {
      screen.timer = 0;
      readScreen(screen);
    }, READ_EVERY_MS);
  });
  EventsOn("chat:shell-exit", (ev: ExitEvent) => {
    if (!screens.has(ev.runId) && starting.size === 0) return;
    const screen = screenOf(ev.runId);
    screen.exit = ev;
    if (screen.key) finish(ev.runId, screen);
  });
}

/** Strips leading `$ ` prompts from shell snippets before running them. */
export function commandOfBlock(text: string): string {
  return text
    .split("\n")
    .map((line) => line.replace(/^\$\s+/, ""))
    .join("\n")
    .trim();
}

/** What a block's run is found by, for as long as the window lives. */
export function chatRunKey(sessionId: string, cardId: string, command: string): string {
  const idPart = cardId || command;
  return sessionId ? `${sessionId}\0${idPart}` : idPart;
}

export function useChatRun(key: string): ChatRun | undefined {
  return useSyncExternalStore(subscribe, () => runs.get(key));
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Runs a block's command in place of any earlier run of it. Its failure to start shows on the card. */
export async function startChatRun(opts: {
  key: string;
  sessionId: string;
  cwd: string;
  command: string;
}): Promise<void> {
  const { key, sessionId, cwd, command } = opts;
  if (!command || starting.has(key) || runs.get(key)?.running) return;
  starting.add(key);
  const earlier = runs.get(key)?.runId;
  const fresh: ChatRun = {
    runId: null, output: "", truncated: false, running: true, exitCode: null, stopped: false,
  };
  setRun(key, fresh);
  try {
    XTerm ??= (await import("@xterm/xterm")).Terminal;
    listen();
    if (earlier) await ClearChatShellRun(earlier);
    const runId = await StartChatShellRun(sessionId, cwd, command);
    if (!runs.has(key)) {
      // Cleared while it was starting.
      dropScreen(runId);
      await ClearChatShellRun(runId);
      return;
    }
    const screen = screenOf(runId);
    screen.key = key;
    patchRun(key, { runId });
    if (screen.exit) finish(runId, screen);
    else readScreen(screen);
  } catch (e) {
    patchRun(key, { running: false, error: errorMessage(e, "Could not run command") });
  } finally {
    starting.delete(key);
    // What another window's runs printed while this one waited for its id.
    if (starting.size === 0) for (const [id, screen] of screens) if (!screen.key) dropScreen(id);
  }
}

/** Ends a run's command. Its card says so once it has. */
export async function stopChatRun(key: string): Promise<void> {
  const run = runs.get(key);
  if (run?.runId && run.running) await StopChatShellRun(run.runId);
}

/** Forgets a block's run, ending it if it is still going. A terminal opened for it stays. */
export function clearChatRun(key: string): void {
  const run = runs.get(key);
  if (!run) return;
  setRun(key, null);
  if (!run.runId) return;
  dropScreen(run.runId);
  void ClearChatShellRun(run.runId).catch(() => undefined);
}

/** Opens a run's own terminal in the bottom panel: all it printed, and a place to answer it. */
export async function showChatRun(key: string): Promise<void> {
  const runId = runs.get(key)?.runId;
  if (!runId) return;
  const dto = await ShowChatShellRun(runId);
  await showSessionBelow({
    ...dto,
    view: "cli",
    kind: "terminal",
    createdAt: String(dto.createdAt),
    delegated: undefined,
    limitResume: undefined,
    botRun: undefined,
  });
}
