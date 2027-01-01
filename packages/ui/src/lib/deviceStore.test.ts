import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  readDevice,
  readDeviceFlag,
  readDeviceJSON,
  readDeviceList,
  readDeviceNumber,
  readDeviceRecord,
  writeDevice,
  writeDeviceJSON,
} from "./deviceStore.ts";

const scope = globalThis as { window?: unknown };

function useStorage(storage: Partial<Storage>) {
  scope.window = { localStorage: storage };
}

describe("deviceStore", () => {
  beforeEach(() => {
    const map = new Map<string, string>();
    useStorage({
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => void map.set(k, v),
      removeItem: (k) => void map.delete(k),
    });
  });
  afterEach(() => {
    delete scope.window;
  });

  it("reads back what it wrote, and forgets", () => {
    writeDevice("a", "1");
    assert.equal(readDevice("a"), "1");
    writeDevice("a", null);
    assert.equal(readDevice("a"), null);
    writeDeviceJSON("b", { x: 1 });
    assert.deepEqual(readDeviceJSON("b", null), { x: 1 });
  });

  it("falls back on anything it can't use", () => {
    writeDevice("bad", "{");
    assert.equal(readDeviceJSON("bad", "fallback"), "fallback");
    assert.deepEqual(readDeviceList("bad"), []);
    writeDeviceJSON("list", ["a", 2, "b"]);
    assert.deepEqual(readDeviceList("list"), ["a", "b"]);
    assert.deepEqual(readDeviceRecord("list"), {});
  });

  it("reads numbers in range only", () => {
    assert.equal(readDeviceNumber("w", 300, 200, 500), 300);
    writeDevice("w", "420");
    assert.equal(readDeviceNumber("w", 300, 200, 500), 420);
    writeDevice("w", "9000");
    assert.equal(readDeviceNumber("w", 300, 200, 500), 300);
    writeDevice("w", "");
    assert.equal(readDeviceNumber("w", 300), 300);
  });

  it("reads flags in either spelling", () => {
    assert.equal(readDeviceFlag("f", true), true);
    writeDevice("f", "0");
    assert.equal(readDeviceFlag("f", true), false);
    writeDevice("f", "true");
    assert.equal(readDeviceFlag("f", false), true);
  });

  it("never throws when storage is blocked", () => {
    useStorage({
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("full");
      },
    });
    writeDevice("a", "1");
    assert.equal(readDevice("a"), null);
    assert.equal(readDeviceNumber("a", 7), 7);
  });
});
