import assert from "node:assert/strict";
import { test } from "node:test";
import { titleBarOverflow } from "./titleBarOverflow.ts";

const rightItems = [
  { id: "live-usage", width: 88 },
  { id: "branch", width: 112 },
  { id: "keep-awake", width: 28 },
  { id: "terminal", width: 28 },
  { id: "browser", width: 28 },
  { id: "run-script", width: 28 },
];
const space = { left: 108, nav: 60, right: 28, leftItems: [], rightItems };

test("an ordinary window folds nothing", () => {
  assert.deepEqual(titleBarOverflow({ ...space, available: 1264 }), { ids: [], hideNav: false });
});

test("half a screen folds the wide items at the inner end first", () => {
  assert.deepEqual(titleBarOverflow({ ...space, available: 704 }), { ids: ["live-usage", "branch"], hideNav: false });
});

test("then the left end's, then back and forward", () => {
  const tight = { ...space, left: 68, leftItems: [{ id: "a", width: 64 }, { id: "b", width: 28 }] };
  const all = [...rightItems.map((item) => item.id), "b", "a"];
  assert.deepEqual(titleBarOverflow({ ...tight, available: 344 }), { ids: all, hideNav: false });
  assert.deepEqual(titleBarOverflow({ ...tight, available: 260 }), { ids: all, hideNav: true });
});

test("an item that draws nothing isn't folded", () => {
  const items = [{ id: "empty", width: 0 }, ...rightItems];
  assert.equal(titleBarOverflow({ ...space, rightItems: items, available: 620 }).ids.includes("empty"), false);
});
