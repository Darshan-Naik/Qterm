import assert from "node:assert/strict";
import { it } from "node:test";
import { nearestEffort } from "./effort.ts";

it("carries an effort to the nearest level a model has", () => {
  assert.equal(nearestEffort("high", ["low", "high"]), "high");
  assert.equal(nearestEffort("max", ["low", "high"]), "high");
  assert.equal(nearestEffort("medium", ["low", "high"]), "low");
  assert.equal(nearestEffort("high", ["default", "low"]), "low");
  assert.equal(nearestEffort("high", ["default"]), "default");
  assert.equal(nearestEffort("high", []), undefined);
});
