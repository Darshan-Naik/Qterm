import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createDeviceFlag } from "./deviceFlag.ts";

describe("createDeviceFlag", () => {
  it("notifies subscribers on local writes and cross-window storage events", () => {
    const store = new Map<string, string>();
    const handlers: Array<(e: StorageEvent) => void> = [];
    const prevWindow = globalThis.window;

    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        localStorage: {
          getItem: (k: string) => store.get(k) ?? null,
          setItem: (k: string, v: string) => store.set(k, v),
          removeItem: (k: string) => store.delete(k),
        },
        addEventListener: (type: string, fn: (e: StorageEvent) => void) => {
          if (type === "storage") handlers.push(fn);
        },
      },
    });

    try {
      const flag = createDeviceFlag("qterm.testFlag", false);
      const seen: boolean[] = [];
      const off = flag.subscribe(() => seen.push(flag.get()));

      assert.equal(flag.get(), false);
      flag.set(true);
      assert.equal(flag.get(), true);
      assert.equal(store.get("qterm.testFlag"), "true");
      assert.deepEqual(seen, [true]);

      // Unrelated storage key is ignored.
      for (const h of handlers) h({ key: "other", newValue: "false" } as StorageEvent);
      assert.equal(flag.get(), true);
      assert.deepEqual(seen, [true]);

      // Another window flips the flag off.
      for (const h of handlers) h({ key: "qterm.testFlag", newValue: "false" } as StorageEvent);
      assert.equal(flag.get(), false);
      assert.deepEqual(seen, [true, false]);

      // Clearing storage falls back to default.
      flag.set(true);
      for (const h of handlers) h({ key: "qterm.testFlag", newValue: null } as StorageEvent);
      assert.equal(flag.get(), false);
      assert.deepEqual(seen, [true, false, true, false]);

      off();
    } finally {
      Object.defineProperty(globalThis, "window", { configurable: true, value: prevWindow });
    }
  });
});
