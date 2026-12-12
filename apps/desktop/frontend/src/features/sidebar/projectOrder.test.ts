import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { dropPlace, moveId } from "./projectOrder.ts";

describe("moveId", () => {
  const ids = ["a", "b", "c", "d"];
  it("moves before or after the target", () => {
    assert.deepEqual(moveId(ids, "d", "b", "before"), ["a", "d", "b", "c"]);
    assert.deepEqual(moveId(ids, "a", "c", "after"), ["b", "c", "a", "d"]);
    assert.deepEqual(moveId(ids, "b", "d", "after"), ["a", "c", "d", "b"]);
  });

  it("leaves the order alone for a no-op drop", () => {
    assert.deepEqual(moveId(ids, "b", "b", "after"), ids);
    assert.deepEqual(moveId(ids, "x", "b", "after"), ids);
    assert.deepEqual(moveId(ids, "b", "a", "after"), ids);
  });
});

describe("dropPlace", () => {
  it("splits the row at its middle", () => {
    assert.equal(dropPlace(110, 100, 32), "before");
    assert.equal(dropPlace(120, 100, 32), "after");
  });
});
