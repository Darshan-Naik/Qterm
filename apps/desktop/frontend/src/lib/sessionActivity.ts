import { uiStore } from "@/store/ui";

/**
 * When each session last did something (an agent status change), for the
 * rail's last-activity times. Per-device, so it lives in localStorage and is
 * written on a short debounce, never on the hook path itself.
 */
const STORAGE_KEY = "qterm.sessionActivity";
const SAVE_DELAY_MS = 2_000;

let saveTimer = 0;

export function loadSessionActivity(): Record<string, number> {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, number> = {};
    for (const [id, at] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof at === "number" && Number.isFinite(at)) out[id] = at;
    }
    return out;
  } catch {
    return {};
  }
}

function save() {
  saveTimer = 0;
  const { sessionActivityAt, sessions, archivedSessions } = uiStore.get();
  // Keep only sessions that still exist, so the map can't grow forever.
  const alive = new Set<string>();
  for (const s of sessions) alive.add(s.id);
  for (const s of archivedSessions) alive.add(s.id);
  const kept: Record<string, number> = {};
  for (const [id, at] of Object.entries(sessionActivityAt)) {
    if (alive.has(id)) kept[id] = at;
  }
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(kept));
  } catch {
    // Storage blocked: times still show for this run.
  }
}

/** Activity map with `sessionId` stamped now. Pair it with the store write that caused it. */
export function withSessionActivity(sessionId: string): Record<string, number> {
  if (!saveTimer) saveTimer = window.setTimeout(save, SAVE_DELAY_MS);
  return { ...uiStore.get().sessionActivityAt, [sessionId]: Date.now() };
}
