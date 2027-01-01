import assert from "node:assert/strict";
import { it } from "node:test";
import { DEFAULT_ORDER, nudged, orderFrom, withShown } from "./sectionOrder.ts";

it("is the default until something was moved", () => {
  assert.deepEqual(orderFrom([]), [...DEFAULT_ORDER]);
});

it("puts a section the saved order doesn't know after the one it follows", () => {
  const old = ["connectors", "usage", "environment", "changes", "gone", "usage"];
  const order = orderFrom(old);
  assert.equal(order.length, DEFAULT_ORDER.length);
  assert.equal(order[order.indexOf("environment") + 1], "context");
  assert.ok(order.indexOf("connectors") < order.indexOf("usage"));
  assert.equal(order[0], "bot-soul");
});

it("moves the sections on show among themselves and leaves the rest in place", () => {
  const order = orderFrom([]);
  const next = withShown(order, ["connectors", "environment", "context", "usage", "changes"]);
  assert.deepEqual(next.slice(0, 5), order.slice(0, 5));
  assert.deepEqual(next.slice(5), ["connectors", "environment", "context", "usage", "changes"]);
});

it("nudges one place, and not past an end", () => {
  assert.deepEqual(nudged(["a", "b", "c"], "b", -1), ["b", "a", "c"]);
  assert.deepEqual(nudged(["a", "b", "c"], "c", 1), ["a", "b", "c"]);
});
