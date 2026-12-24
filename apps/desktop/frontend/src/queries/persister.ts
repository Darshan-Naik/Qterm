import { setDefaultConfig, type Persister } from "qortex-query";

const STORAGE_KEY = "qterm:query-cache";
const BUSTER = "1";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const SYNC_DEBOUNCE_MS = 250;
const MAX_PAYLOAD_BYTES = 1_500_000;

type StoredEntry = {
  key: string;
  data: unknown;
  updatedAt: number;
};

type StoredPayload = {
  buster: string;
  entries: StoredEntry[];
};

type InternalQueryEntry = {
  key?: string;
  data?: unknown;
  updatedAt?: number;
  status?: string;
  persist?: boolean;
};

function readStorage(storage: Storage | undefined): StoredPayload | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredPayload>;
    if (parsed.buster !== BUSTER || !Array.isArray(parsed.entries)) {
      storage.removeItem(STORAGE_KEY);
      return null;
    }
    return { buster: BUSTER, entries: parsed.entries };
  } catch {
    return null;
  }
}

/**
 * Every window writes the same store from its own cache: what another one
 * fetched since, or this one never asked for, stays.
 */
function mergeStored(entries: StoredEntry[], stored: StoredEntry[], now: number) {
  const own = new Map(entries.map((entry, index) => [entry.key, index]));
  for (const other of stored) {
    if (!other || typeof other.updatedAt !== "number" || now - other.updatedAt > MAX_AGE_MS) continue;
    const index = own.get(other.key);
    if (index === undefined) entries.push(other);
    else if (other.updatedAt > entries[index].updatedAt) entries[index] = other;
  }
}

export function createLocalQueryPersister(
  storage: Storage | undefined = (() => {
    try {
      return typeof window !== "undefined" ? window.localStorage : undefined;
    } catch {
      return undefined;
    }
  })(),
  debounceMs = SYNC_DEBOUNCE_MS,
): Persister {
  let timer: ReturnType<typeof setTimeout> | null = null;

  const flush = (cache: Map<string, unknown>) => {
    if (!storage) return;
    const now = Date.now();
    const entries: StoredEntry[] = [];
    for (const [key, raw] of cache.entries()) {
      const entry = raw as InternalQueryEntry | null;
      if (!entry || entry.persist !== true || entry.status !== "success" || entry.data === undefined) {
        continue;
      }
      const updatedAt = typeof entry.updatedAt === "number" ? entry.updatedAt : now;
      if (now - updatedAt > MAX_AGE_MS) continue;
      entries.push({ key, data: entry.data, updatedAt });
    }
    mergeStored(entries, readStorage(storage)?.entries ?? [], now);
    try {
      const payload: StoredPayload = { buster: BUSTER, entries };
      const serialized = JSON.stringify(payload);
      if (serialized.length <= MAX_PAYLOAD_BYTES) {
        storage.setItem(STORAGE_KEY, serialized);
        return;
      }
      // Keep newest entries first when over the soft storage cap.
      entries.sort((a, b) => b.updatedAt - a.updatedAt);
      const trimmed: StoredEntry[] = [];
      let approx = 32;
      for (const item of entries) {
        const chunk = JSON.stringify(item);
        if (approx + chunk.length + 2 > MAX_PAYLOAD_BYTES) break;
        trimmed.push(item);
        approx += chunk.length + 2;
      }
      storage.setItem(STORAGE_KEY, JSON.stringify({ buster: BUSTER, entries: trimmed }));
    } catch {
      // Ignore quota / private-mode storage errors; queries stay in memory.
    }
  };

  return {
    load(cache: Map<string, unknown>) {
      const stored = readStorage(storage);
      if (!stored) return;
      const now = Date.now();
      for (const item of stored.entries) {
        if (!item || typeof item.key !== "string" || item.data === undefined) continue;
        if (typeof item.updatedAt !== "number" || now - item.updatedAt > MAX_AGE_MS) continue;
        if (cache.has(item.key)) continue;
        cache.set(item.key, {
          key: item.key,
          data: item.data,
          updatedAt: item.updatedAt,
          status: "success",
          isSuccess: true,
          isError: false,
          isInvalidated: false,
          staleTime: 0,
          refetchOnSubscribe: "stale",
          enabled: true,
          persist: true,
          fromPersisterCache: true,
        });
      }
    },
    sync(cache: Map<string, unknown>) {
      if (!storage) return;
      if (debounceMs <= 0) {
        flush(cache);
        return;
      }
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        flush(cache);
      }, debounceMs);
    },
    clear() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      try {
        storage?.removeItem(STORAGE_KEY);
      } catch {
        /* ignore */
      }
    },
  };
}

let initialized = false;

/** Installs the localStorage query persister once before React mounts. */
export function initQueryPersister(): void {
  if (initialized) return;
  initialized = true;
  setDefaultConfig({ persister: createLocalQueryPersister() });
}
