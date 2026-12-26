import { useSyncExternalStore } from "react";
import { Call } from "@wailsio/runtime";
import { EventsOn } from "../../../wailsjs/runtime/runtime";

/** Transient live shell execution state for one runnable chat shell card. */
export type ChatRun = {
  key: string;
  runId: string | null;
  command: string;
  output: string;
  truncated: boolean;
  running: boolean;
  exitCode: number | null;
  stopped: boolean;
  error?: string;
  stamp: number;
};

export type StartChatRunResult =
  | { ok: true; runId: string }
  | { ok: false; unavailable: boolean; error: string };

type ShellOutputPayload = {
  runId?: string;
  id?: string;
  data?: string;
  chunk?: string;
  output?: string;
  text?: string;
};

type ShellExitPayload = {
  runId?: string;
  id?: string;
  exitCode?: number;
  code?: number;
  error?: string;
  stopped?: boolean;
};

const MAX_LINES = 250;
const MAX_CHARS = 48_000;

const runs = new Map<string, ChatRun>();
const runIdToKey = new Map<string, string>();
const startingKeys = new Set<string>();
const listeners = new Set<() => void>();

// Buffers events that arrive between backend launch and RPC promise resolution.
const MAX_EARLY_ENTRIES = 32;
const MAX_CLEARED_RUN_IDS = 64;
const earlyOutputs = new Map<string, string[]>();
const earlyExits = new Map<string, ShellExitPayload>();
const clearedRunIds = new Set<string>();
const pendingOutputs = new Map<string, string>();
let outputRaf = 0;

let stampCounter = 0;
let watching = false;

function markRunCleared(runId: string) {
  clearedRunIds.add(runId);
  earlyOutputs.delete(runId);
  earlyExits.delete(runId);
  if (clearedRunIds.size > MAX_CLEARED_RUN_IDS) {
    const oldest = clearedRunIds.values().next().value;
    if (oldest !== undefined) clearedRunIds.delete(oldest);
  }
}

function capMapSize<K, V>(map: Map<K, V>, max: number) {
  while (map.size > max) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

function flushPendingOutputs() {
  outputRaf = 0;
  if (pendingOutputs.size === 0) return;
  let changed = false;
  for (const [key, chunk] of pendingOutputs) {
    const cur = runs.get(key);
    if (!cur || !chunk) continue;
    const next = appendOutput(cur.output, chunk, cur.truncated);
    if (next.output !== cur.output || next.truncated !== cur.truncated) {
      runs.set(key, { ...cur, ...next, stamp: ++stampCounter });
      changed = true;
    }
  }
  pendingOutputs.clear();
  if (changed) notify();
}

function queueOutput(key: string, chunk: string) {
  if (!chunk) return;
  const prev = pendingOutputs.get(key);
  pendingOutputs.set(key, prev ? prev + chunk : chunk);
  if (typeof requestAnimationFrame === "function") {
    if (!outputRaf) {
      outputRaf = requestAnimationFrame(flushPendingOutputs);
    }
  } else {
    flushPendingOutputs();
  }
}

function notify() {
  for (const fn of listeners) fn();
}

function setRun(key: string, next: ChatRun) {
  runs.set(key, next);
  notify();
}

function patchRun(key: string, patch: Partial<ChatRun>) {
  const cur = runs.get(key);
  if (!cur) return;
  runs.set(key, { ...cur, ...patch, stamp: ++stampCounter });
  notify();
}

/** Strips common ANSI escape sequences so streaming output stays clean in plain text. */
export function stripAnsi(input: string): string {
  return input
    .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "")
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
    .replace(/\x1b[@-Z\\-_]/g, "");
}

/** Appends a chunk to the capped output buffer, normalizing CRLF and carriage-return progress lines. */
function appendOutput(
  prev: string,
  chunk: string,
  alreadyTruncated: boolean
): { output: string; truncated: boolean } {
  const cleaned = stripAnsi(chunk).replace(/\r\n/g, "\n");
  if (!cleaned) return { output: prev, truncated: alreadyTruncated };

  // Handle single-\r progress updates by replacing the current trailing line segment.
  let combined = prev;
  const parts = cleaned.split("\r");
  for (let i = 0; i < parts.length; i++) {
    const seg = parts[i];
    if (i > 0) {
      const nl = combined.lastIndexOf("\n");
      combined = nl >= 0 ? combined.slice(0, nl + 1) : "";
    }
    combined += seg;
  }

  let truncated = alreadyTruncated;
  const lines = combined.split("\n");
  if (lines.length > MAX_LINES) {
    combined = lines.slice(-MAX_LINES).join("\n");
    truncated = true;
  }
  if (combined.length > MAX_CHARS) {
    combined = combined.slice(-MAX_CHARS);
    truncated = true;
  }
  return { output: combined, truncated };
}

/** Strips leading `$ ` prompts from shell snippets before executing them. */
export function commandOfBlock(text: string): string {
  return text
    .split("\n")
    .map((line) => line.replace(/^\$\s+/, ""))
    .join("\n")
    .trim();
}

/** Stable transient key per card/command within a session. */
export function chatRunKey(sessionId: string, cardId: string, command: string): string {
  const idPart = cardId || command;
  return sessionId ? `${sessionId}\0${idPart}` : idPart;
}

export function getChatRun(key: string): ChatRun | undefined {
  return runs.get(key);
}

export function subscribeChatRuns(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useChatRun(key: string): ChatRun | undefined {
  return useSyncExternalStore(
    subscribeChatRuns,
    () => runs.get(key),
    () => undefined
  );
}

function applyOutput(key: string, chunk: string) {
  const cur = runs.get(key);
  if (!cur || !chunk) return;
  const next = appendOutput(cur.output, chunk, cur.truncated);
  if (next.output !== cur.output || next.truncated !== cur.truncated) {
    patchRun(key, next);
  }
}

function applyExit(key: string, payload: ShellExitPayload) {
  const queued = pendingOutputs.get(key);
  if (queued) {
    pendingOutputs.delete(key);
    applyOutput(key, queued);
  }
  const cur = runs.get(key);
  if (!cur) return;
  const code =
    typeof payload.exitCode === "number"
      ? payload.exitCode
      : typeof payload.code === "number"
        ? payload.code
        : null;
  patchRun(key, {
    running: false,
    exitCode: code,
    stopped: cur.stopped || payload.stopped === true,
    error: payload.error || cur.error,
  });
}

function ensureWatching() {
  if (watching) return;
  watching = true;

  EventsOn("chat:shell-output", (raw: unknown) => {
    const payload = (raw && typeof raw === "object" ? raw : {}) as ShellOutputPayload;
    const runId = String(payload.runId || payload.id || "");
    const chunk =
      typeof payload.data === "string"
        ? payload.data
        : typeof payload.chunk === "string"
          ? payload.chunk
          : typeof payload.output === "string"
            ? payload.output
            : typeof payload.text === "string"
              ? payload.text
              : "";
    if (!runId || !chunk || clearedRunIds.has(runId)) return;
    const key = runIdToKey.get(runId);
    if (!key) {
      const buf = earlyOutputs.get(runId) ?? [];
      buf.push(chunk);
      earlyOutputs.set(runId, buf);
      capMapSize(earlyOutputs, MAX_EARLY_ENTRIES);
      return;
    }
    queueOutput(key, chunk);
  });

  EventsOn("chat:shell-exit", (raw: unknown) => {
    const payload = (raw && typeof raw === "object" ? raw : {}) as ShellExitPayload;
    const runId = String(payload.runId || payload.id || "");
    if (!runId || clearedRunIds.has(runId)) return;
    const key = runIdToKey.get(runId);
    if (!key) {
      earlyExits.set(runId, payload);
      capMapSize(earlyExits, MAX_EARLY_ENTRIES);
      return;
    }
    applyExit(key, payload);
    runIdToKey.delete(runId);
  });
}

function isUnavailableError(err: unknown): boolean {
  const msg = String((err as { message?: string })?.message || err || "").toLowerCase();
  return (
    msg.includes("not found") ||
    msg.includes("unknown method") ||
    msg.includes("no such method") ||
    msg.includes("not registered") ||
    msg.includes("method does not exist") ||
    msg.includes("startchatshellrun")
  );
}

/** Starts a transient live shell run via the backend, falling back cleanly if unavailable. */
export async function startChatRun(opts: {
  key: string;
  sessionId: string;
  cwd: string;
  command: string;
}): Promise<StartChatRunResult> {
  const { key, sessionId, cwd } = opts;
  const command = commandOfBlock(opts.command);
  if (!command) return { ok: false, unavailable: false, error: "Empty command" };

  if (startingKeys.has(key) || runs.get(key)?.running) {
    return { ok: true, runId: runs.get(key)?.runId || "" };
  }

  ensureWatching();
  startingKeys.add(key);

  // Stop any previous runId mapped to this card before replacing it.
  const previous = runs.get(key);
  if (previous?.runId) {
    runIdToKey.delete(previous.runId);
  }

  setRun(key, {
    key,
    runId: null,
    command,
    output: "",
    truncated: false,
    running: true,
    exitCode: null,
    stopped: false,
    stamp: ++stampCounter,
  });

  try {
    const res = (await Call.ByName(
      "main.App.StartChatShellRun",
      sessionId,
      cwd,
      command
    )) as string | { runId?: string; id?: string } | null | undefined;

    const runId =
      typeof res === "string"
        ? res
        : res && typeof res === "object"
          ? String(res.runId || res.id || "")
          : "";

    if (!runId) {
      runs.delete(key);
      notify();
      return { ok: false, unavailable: true, error: "StartChatShellRun returned no run ID" };
    }

    runIdToKey.set(runId, key);
    patchRun(key, { runId });

    // Flush any events that landed before the RPC promise resolved.
    const buffered = earlyOutputs.get(runId);
    if (buffered) {
      earlyOutputs.delete(runId);
      for (const chunk of buffered) applyOutput(key, chunk);
    }
    const bufferedExit = earlyExits.get(runId);
    if (bufferedExit) {
      earlyExits.delete(runId);
      applyExit(key, bufferedExit);
      runIdToKey.delete(runId);
    }

    return { ok: true, runId };
  } catch (err) {
    const unavailable = isUnavailableError(err);
    const error = String((err as { message?: string })?.message || err || "Could not start command");
    if (unavailable) {
      runs.delete(key);
      notify();
    } else {
      patchRun(key, { running: false, error });
    }
    return { ok: false, unavailable, error };
  } finally {
    startingKeys.delete(key);
  }
}

/** Stops an active transient shell run. */
export async function stopChatRun(key: string): Promise<void> {
  const cur = runs.get(key);
  if (!cur?.runId || !cur.running) return;
  patchRun(key, { stopped: true });
  try {
    await Call.ByName("main.App.StopChatShellRun", cur.runId);
  } catch {
    patchRun(key, { running: false, stopped: true });
  }
}

/** Clears a card's transient output (stopping it first if still running). */
export function clearChatRun(key: string): void {
  const cur = runs.get(key);
  if (!cur) return;
  pendingOutputs.delete(key);
  if (cur.runId) {
    runIdToKey.delete(cur.runId);
    markRunCleared(cur.runId);
    if (cur.running) {
      void Call.ByName("main.App.StopChatShellRun", cur.runId).catch(() => undefined);
    }
  }
  runs.delete(key);
  notify();
}
