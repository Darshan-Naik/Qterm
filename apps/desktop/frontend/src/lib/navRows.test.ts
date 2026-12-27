import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { rowStep } from "./navRows.ts";

describe("rowStep", () => {
  it("moves one row and stops at the ends", () => {
    assert.equal(rowStep("ArrowDown", 0, 3), 1);
    assert.equal(rowStep("ArrowDown", 2, 3), 2);
    assert.equal(rowStep("ArrowUp", 2, 3), 1);
    assert.equal(rowStep("ArrowUp", 0, 3), 0);
  });

  it("goes to the first and last row", () => {
    assert.equal(rowStep("Home", 2, 3), 0);
    assert.equal(rowStep("End", 0, 3), 2);
  });

  it("enters the list from above it", () => {
    assert.equal(rowStep("ArrowDown", -1, 3), 0);
    assert.equal(rowStep("ArrowUp", -1, 3), 0);
  });

  it("leaves other keys and empty lists alone", () => {
    assert.equal(rowStep("Enter", 1, 3), null);
    assert.equal(rowStep("ArrowDown", -1, 0), null);
  });
});
