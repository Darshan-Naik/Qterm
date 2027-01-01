/**
 * Coordinates local setting saves and incoming `settings:changed` events within a
 * window so a window is never reverted by the echo of its own save and bursts of
 * events coalesce into minimal config reads.
 */

export type SettingsFollower = {
  notifyChanged: () => void;
  dispose: () => void;
};

type Waiter = { resolve: () => void; reject: (err: unknown) => void };

export function createSettingsLive(defaultCoalesceMs = 50) {
  let inFlight = 0;
  let localGen = 0;
  const idleListeners = new Set<() => void>();

  const bumpGen = () => {
    localGen += 1;
  };

  const notifyIdle = () => {
    if (inFlight !== 0) return;
    for (const fn of idleListeners) fn();
  };

  /** Wraps a local setting save so incoming reads wait for it and stale reads are dropped. */
  async function trackWrite<T>(fn: () => Promise<T>): Promise<T> {
    inFlight += 1;
    localGen += 1;
    try {
      return await fn();
    } finally {
      inFlight -= 1;
      notifyIdle();
    }
  }

  /**
   * Serializes rapid writes to the same setting (latest value wins) inside a single
   * in-flight span so out-of-order RPCs and mid-burst echo reads cannot happen.
   */
  function createLatestWriter<T>(write: (value: T) => Promise<unknown>): (value: T) => Promise<void> {
    let running = false;
    let hasNext = false;
    let nextValue: T | undefined;
    let queuedWaiters: Waiter[] = [];

    return (value: T) =>
      new Promise<void>((resolve, reject) => {
        bumpGen();
        hasNext = true;
        nextValue = value;
        queuedWaiters.push({ resolve, reject });
        if (running) return;
        running = true;
        void trackWrite(async () => {
          try {
            while (hasNext) {
              const current = nextValue as T;
              const waiters = queuedWaiters;
              hasNext = false;
              nextValue = undefined;
              queuedWaiters = [];
              try {
                await write(current);
                for (const w of waiters) w.resolve();
              } catch (err) {
                for (const w of waiters) w.reject(err);
              }
            }
          } finally {
            running = false;
          }
        });
      });
  }

  /**
   * Follows `settings:changed` for one window: coalesces event bursts, defers reads
   * while local writes are in flight, and drops any read superseded by a newer local write.
   */
  function follow<C>({
    read,
    apply,
    coalesceMs = defaultCoalesceMs,
  }: {
    read: () => Promise<C>;
    apply: (cfg: C) => void;
    coalesceMs?: number;
  }): SettingsFollower {
    let stopped = false;
    let pending = false;
    let reading = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const clearTimer = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const run = () => {
      timer = null;
      if (stopped || !pending || inFlight > 0 || reading) return;
      pending = false;
      reading = true;
      const genAtStart = localGen;
      void read()
        .then((cfg) => {
          if (stopped) return;
          // Superseded: read again once the window's own saves are through.
          if (inFlight > 0 || localGen !== genAtStart) pending = true;
          else apply(cfg);
        })
        .catch(() => undefined)
        .finally(() => {
          reading = false;
          if (!stopped && pending && inFlight === 0) schedule();
        });
    };

    const schedule = () => {
      if (stopped || !pending || inFlight > 0 || reading) return;
      clearTimer();
      timer = setTimeout(run, coalesceMs);
    };

    const onIdle = () => {
      if (pending) schedule();
    };
    idleListeners.add(onIdle);

    return {
      notifyChanged() {
        if (stopped) return;
        pending = true;
        schedule();
      },
      dispose() {
        stopped = true;
        pending = false;
        clearTimer();
        idleListeners.delete(onIdle);
      },
    };
  }

  return {
    trackWrite,
    createLatestWriter,
    follow,
    hasPendingWrites: () => inFlight > 0,
  };
}

const windowSettings = createSettingsLive(50);

export const trackSettingWrite = windowSettings.trackWrite;
export const createLatestSettingWriter = windowSettings.createLatestWriter;
export const followSettingsLive = windowSettings.follow;

const refreshListeners = new Set<() => void>();

/** Runs `fn` when this window's single coalesced settings listener catches up. */
export function subscribeSettingsRefresh(fn: () => void): () => void {
  refreshListeners.add(fn);
  return () => {
    refreshListeners.delete(fn);
  };
}

export function notifySettingsRefreshes() {
  for (const fn of refreshListeners) fn();
}
