/**
 * Per-device conveniences (last picks, view modes) kept in localStorage.
 * Storage can be full or blocked; a read then falls back and a write is
 * skipped, so nothing here ever throws.
 */
export function readDeviceJSON<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeDeviceJSON(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the pick still holds for this run.
  }
}
