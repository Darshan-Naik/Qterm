import { readDeviceRecord, writeDeviceJSON } from "@/lib/deviceStore";
import { uiStore } from "@/store/ui";

/**
 * When each session's agent last did something, for the
 * rail's last-activity times. Per-device, so it lives in localStorage and is
 * written on a short debounce, never on the hook path itself.
 */
const STORAGE_KEY = "qterm.sessionActivity";
const SAVE_DELAY_MS = 2_000;

let saveTimer = 0;

export function loadSessionActivity(): Record<string, number> {
  const saved = Object.entries(readDeviceRecord<unknown>(STORAGE_KEY));
  return Object.fromEntries(
    saved.filter((entry): entry is [string, number] => typeof entry[1] === "number" && Number.isFinite(entry[1]))
  );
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
  writeDeviceJSON(STORAGE_KEY, kept);
}

/** Write the times out shortly: after the store change that moved one. */
export function saveSessionActivitySoon(): void {
  if (!saveTimer) saveTimer = window.setTimeout(save, SAVE_DELAY_MS);
}
