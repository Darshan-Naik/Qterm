import assert from "node:assert/strict";
import { test } from "node:test";
import { justArrived } from "./arrivals.ts";

const known = new Set(["a", "b"]);

test("what came after the last row there was just arrived", () => {
  assert.deepEqual(justArrived(known, ["a", "b", "c", "d"]), ["c", "d"]);
  assert.deepEqual(justArrived(new Set(), ["first"]), ["first"]);
});

test("rows put in above, or taken away, aren't arrivals", () => {
  assert.deepEqual(justArrived(known, ["a", "x", "b"]), []);
  assert.deepEqual(justArrived(known, ["a"]), []);
});

test("a whole conversation coming in isn't one either", () => {
  assert.deepEqual(justArrived(new Set(), ["a", "b", "c", "d", "e"]), []);
});
