import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createLocalQueryPersister } from "./persister.ts";

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => map.get(k) ?? null,
    key: (i: number) => [...map.keys()][i] ?? null,
    removeItem: (k: string) => {
      map.delete(k);
    },
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

describe("createLocalQueryPersister", () => {
  it("persists only successful opt-in entries and hydrates them on reload", () => {
    const storage = memoryStorage();
    const p1 = createLocalQueryPersister(storage, 0);
    const cache1 = new Map<string, unknown>([
      ["agent-usage", { key: "agent-usage", status: "success", data: [{ id: "claude" }], updatedAt: Date.now(), persist: true }],
      ["ephemeral", { key: "ephemeral", status: "success", data: [1, 2, 3], updatedAt: Date.now(), persist: false }],
      ["failed", { key: "failed", status: "error", data: undefined, updatedAt: Date.now(), persist: true }],
    ]);
    p1.sync(cache1);

    const cache2 = new Map<string, unknown>();
    const p2 = createLocalQueryPersister(storage, 0);
    p2.load(cache2, false);

    assert.equal(cache2.has("agent-usage"), true);
    assert.equal(cache2.has("ephemeral"), false);
    assert.equal(cache2.has("failed"), false);
    const hydrated = cache2.get("agent-usage") as { data: unknown[]; fromPersisterCache: boolean };
    assert.deepEqual(hydrated.data, [{ id: "claude" }]);
    assert.equal(hydrated.fromPersisterCache, true);
  });

  it("keeps what another window saved since", () => {
    const storage = memoryStorage();
    const now = Date.now();
    const entry = (key: string, data: string, updatedAt: number): [string, unknown] => [
      key,
      { key, status: "success", data, updatedAt, persist: true },
    ];
    createLocalQueryPersister(storage, 0).sync(new Map([entry("shared", "new", now), entry("theirs", "x", now)]));
    createLocalQueryPersister(storage, 0).sync(new Map([entry("shared", "old", now - 1000), entry("mine", "y", now)]));

    const cache = new Map<string, unknown>();
    createLocalQueryPersister(storage, 0).load(cache, false);
    assert.equal((cache.get("shared") as { data: string }).data, "new");
    assert.deepEqual([...cache.keys()].sort(), ["mine", "shared", "theirs"]);
  });

  it("drops entries older than 7 days", () => {
    const storage = memoryStorage();
    const p1 = createLocalQueryPersister(storage, 0);
    const oldTs = Date.now() - 8 * 24 * 60 * 60 * 1000;
    p1.sync(
      new Map<string, unknown>([
        ["stale", { key: "stale", status: "success", data: { a: 1 }, updatedAt: oldTs, persist: true }],
      ]),
    );
    const cache2 = new Map<string, unknown>();
    p1.load(cache2, false);
    assert.equal(cache2.size, 0);
  });
});
