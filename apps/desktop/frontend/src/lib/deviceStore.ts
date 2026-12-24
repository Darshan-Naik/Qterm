/**
 * Per-device conveniences (last picks, view modes) kept in localStorage.
 * Storage can be full or blocked; a read then falls back and a write is
 * skipped, so nothing here ever throws.
 */
export function readDevice(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Null forgets the key. */
export function writeDevice(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Storage full or blocked: the pick still holds for this run.
  }
}

export function readDeviceJSON<T>(key: string, fallback: T): T {
  const raw = readDevice(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeDeviceJSON(key: string, value: unknown): void {
  writeDevice(key, JSON.stringify(value));
}

/** An on/off choice; unset reads as `fallback`. */
export function readDeviceFlag(key: string, fallback: boolean): boolean {
  const raw = readDevice(key);
  if (raw === "true" || raw === "1") return true;
  if (raw === "false" || raw === "0") return false;
  return fallback;
}

/** A size or count; unset or out of range reads as `fallback`. */
export function readDeviceNumber(key: string, fallback: number, min = -Infinity, max = Infinity): number {
  const raw = readDevice(key);
  const n = raw === null || raw.trim() === "" ? NaN : Number(raw);
  return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
}
