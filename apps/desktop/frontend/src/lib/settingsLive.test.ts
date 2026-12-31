import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createSettingsLive } from "./settingsLive.ts";

function deferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("createSettingsLive", () => {
  it("never reverts a store to A when A's save echo arrives while B is in flight", async () => {
    const live = createSettingsLive(10);
    let backend = { uiZoom: 100 };
    let store = { uiZoom: 100 };
    const applied: number[] = [];

    const writeA = deferred();
    const writeB = deferred();
    const written: number[] = [];

    const saveZoom = live.createLatestWriter<number>(async (zoom) => {
      written.push(zoom);
      if (zoom === 110) {
        await writeA.promise;
        backend = { uiZoom: 110 };
        follower.notifyChanged();
      } else {
        await writeB.promise;
        backend = { uiZoom: zoom };
        follower.notifyChanged();
      }
    });

    const follower = live.follow({
      read: async () => ({ ...backend }),
      apply: (cfg) => {
        store = cfg;
        applied.push(cfg.uiZoom);
      },
    });

    // Hammer zoom three times: 110 -> 120 -> 130.
    store = { uiZoom: 110 };
    const p1 = saveZoom(110);
    store = { uiZoom: 120 };
    const p2 = saveZoom(120);
    store = { uiZoom: 130 };
    const p3 = saveZoom(130);

    // First write completes and emits settings:changed while 130 is still queued/in-flight.
    writeA.resolve();
    await p1;
    await sleep(30);

    // Store must NEVER flicker back to 110.
    assert.equal(store.uiZoom, 130);
    assert.deepEqual(applied, []);
    // Intermediate 120 was superseded; only 110 and 130 were sent.
    assert.deepEqual(written, [110, 130]);

    // Final write completes.
    writeB.resolve();
    await Promise.all([p2, p3]);
    await sleep(30);

    assert.equal(store.uiZoom, 130);
    assert.deepEqual(applied, [130]);
    follower.dispose();
  });

  it("discards an in-flight read that started before a newer local write", async () => {
    const live = createSettingsLive(5);
    let store = { fontSize: 13 };
    const staleRead = deferred<{ fontSize: number }>();
    const writeNext = deferred();

    const follower = live.follow({
      read: () => staleRead.promise,
      apply: (cfg) => {
        store = cfg;
      },
    });

    // An external event triggers a read that returns stale fontSize 13.
    follower.notifyChanged();
    await sleep(15);

    // Before that read resolves, the user changes fontSize locally to 14.
    store = { fontSize: 14 };
    const saving = live.trackWrite(() => writeNext.promise);

    staleRead.resolve({ fontSize: 13 });
    await sleep(10);

    // The stale read must be ignored so fontSize stays 14.
    assert.equal(store.fontSize, 14);

    writeNext.resolve();
    await saving;
    follower.dispose();
  });

  it("reads again after a superseded read, so a change from elsewhere isn't lost", async () => {
    const live = createSettingsLive(5);
    let saved = { fontSize: 13, glow: false };
    let store = { fontSize: 12, glow: true };
    const first = deferred<typeof saved>();
    let reads = 0;
    const follower = live.follow({
      read: () => (++reads === 1 ? first.promise : Promise.resolve(saved)),
      apply: (cfg) => {
        store = cfg;
      },
    });
    follower.notifyChanged();
    await sleep(15);

    // A save of the window's own that brings no event back.
    const old = saved;
    await live.trackWrite(async () => {
      saved = { ...saved, fontSize: 14 };
      store = { ...store, fontSize: 14 };
    });
    first.resolve(old);
    await sleep(25);

    assert.deepEqual(store, { fontSize: 14, glow: false });
    follower.dispose();
  });

  it("holds two different back-to-back toggles without reverting the second", async () => {
    const live = createSettingsLive(10);
    let backend = { composerGlow: true, showLiveUsage: true };
    let store = { ...backend };

    const toggle1 = deferred();
    const toggle2 = deferred();

    const follower = live.follow({
      read: async () => ({ ...backend }),
      apply: (cfg) => {
        store = cfg;
      },
    });

    store.composerGlow = false;
    const p1 = live.trackWrite(async () => {
      await toggle1.promise;
      backend = { ...backend, composerGlow: false };
      follower.notifyChanged();
    });

    store.showLiveUsage = false;
    const p2 = live.trackWrite(async () => {
      await toggle2.promise;
      backend = { ...backend, showLiveUsage: false };
      follower.notifyChanged();
    });

    // Toggle 1 finishes while toggle 2 is still in flight.
    toggle1.resolve();
    await p1;
    await sleep(25);

    assert.deepEqual(store, { composerGlow: false, showLiveUsage: false });

    // Toggle 2 finishes; final read matches both toggles.
    toggle2.resolve();
    await p2;
    await sleep(25);

    assert.deepEqual(store, { composerGlow: false, showLiveUsage: false });
    follower.dispose();
  });

  it("coalesces a burst of events into one read", async () => {
    const live = createSettingsLive(25);
    let reads = 0;
    let latest = 12;
    let applied = 12;

    const follower = live.follow({
      read: async () => {
        reads += 1;
        return { fontSize: latest };
      },
      apply: (cfg) => {
        applied = cfg.fontSize;
      },
    });

    // Simulate a rapid burst of 20 events (like dragging a slider).
    for (let i = 1; i <= 20; i += 1) {
      latest = 10 + i;
      follower.notifyChanged();
    }

    await sleep(60);
    assert.equal(reads, 1);
    assert.equal(applied, 30);
    follower.dispose();
  });

  it("applies external changes promptly when idle", async () => {
    const live = createSettingsLive(10);
    let applied = 100;

    const follower = live.follow({
      read: async () => ({ uiZoom: 120 }),
      apply: (cfg) => {
        applied = cfg.uiZoom;
      },
    });

    follower.notifyChanged();
    await sleep(30);
    assert.equal(applied, 120);
    follower.dispose();
  });
});
