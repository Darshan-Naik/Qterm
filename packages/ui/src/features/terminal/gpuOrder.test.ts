import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { markShown } from "./gpuOrder.ts";

describe("markShown", () => {
  it("adds a terminal at the recent end", () => {
    assert.deepEqual(markShown(["a"], "b", 3), { order: ["a", "b"], evicted: [] });
  });

  it("moves one already held instead of holding it twice", () => {
    assert.deepEqual(markShown(["a", "b", "c"], "a", 3), { order: ["b", "c", "a"], evicted: [] });
  });

  it("lets go of the least recently shown past the cap", () => {
    assert.deepEqual(markShown(["a", "b", "c"], "d", 3), { order: ["b", "c", "d"], evicted: ["a"] });
    assert.deepEqual(markShown(["a", "b", "c", "d"], "e", 2), { order: ["d", "e"], evicted: ["a", "b", "c"] });
  });

  it("never evicts the one being shown", () => {
    assert.deepEqual(markShown([], "a", 0), { order: ["a"], evicted: [] });
  });
});
