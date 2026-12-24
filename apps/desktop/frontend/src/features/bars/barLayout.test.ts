import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  barItemAfter,
  placeBarItem,
  resolveBarAreas,
  sanitizeBarLayout,
  setBarItemHidden,
  type BarArea,
} from "./barLayout.ts";

const top = (id: string): { id: string; area: BarArea } => ({ id, area: "top-right" });
const defaults = [top("branch"), top("awake"), top("terminal"), { id: "ext:cpu", area: "bottom-left" as const }];

describe("resolveBarAreas", () => {
  it("starts everything in its own place", () => {
    const areas = resolveBarAreas(defaults, null);
    assert.deepEqual(areas["top-right"], ["branch", "awake", "terminal"]);
    assert.deepEqual(areas["bottom-left"], ["ext:cpu"]);
  });

  it("puts an item new since beside its neighbour", () => {
    const layout = { areas: { "top-right": ["terminal", "branch"] as string[] } };
    assert.deepEqual(resolveBarAreas(defaults, layout)["top-right"], ["terminal", "branch", "awake"]);
  });

  it("keeps an item in one area only", () => {
    const layout = { areas: { "top-left": ["branch"], "bottom-right": ["branch"] } };
    const areas = resolveBarAreas(defaults, layout);
    assert.deepEqual(areas["top-left"], ["branch"]);
    assert.deepEqual(areas["bottom-right"], []);
    assert.deepEqual(areas["top-right"], ["awake", "terminal"]);
  });
});

describe("placeBarItem", () => {
  it("moves between bars and writes down only where it lands", () => {
    const areas = resolveBarAreas(defaults, null);
    const layout = placeBarItem(null, areas, "awake", "bottom-left", "ext:cpu");
    assert.deepEqual(layout.areas, { "bottom-left": ["awake", "ext:cpu"] });
    assert.deepEqual(resolveBarAreas(defaults, layout)["top-right"], ["branch", "terminal"]);
  });

  it("reorders within an area", () => {
    const areas = resolveBarAreas(defaults, null);
    assert.deepEqual(placeBarItem(null, areas, "terminal", "top-right", "branch").areas, {
      "top-right": ["terminal", "branch", "awake"],
    });
  });

  it("leaves a drop on itself alone", () => {
    const layout = { hidden: ["x"] };
    assert.equal(placeBarItem(layout, resolveBarAreas(defaults, layout), "awake", "top-right", "awake"), layout);
  });

  it("takes the item out of the area it was in", () => {
    const first = placeBarItem(null, resolveBarAreas(defaults, null), "awake", "top-left", null);
    const second = placeBarItem(first, resolveBarAreas(defaults, first), "awake", "bottom-right", null);
    assert.deepEqual(second.areas, { "top-left": [], "bottom-right": ["awake"] });
  });
});

describe("hiding", () => {
  it("adds once and takes back out", () => {
    const hidden = setBarItemHidden(setBarItemHidden(null, "a", true), "a", true);
    assert.deepEqual(hidden.hidden, ["a"]);
    assert.deepEqual(setBarItemHidden(hidden, "a", false).hidden, []);
  });
});

describe("sanitizeBarLayout", () => {
  it("drops what it can't use", () => {
    assert.equal(sanitizeBarLayout(null), null);
    assert.equal(sanitizeBarLayout({ areas: { middle: ["a"] }, hidden: [] }), null);
    assert.deepEqual(sanitizeBarLayout({ areas: { "top-left": ["a", 3] }, hidden: ["b", null] }), {
      areas: { "top-left": ["a"] },
      hidden: ["b"],
    });
  });
});

describe("barItemAfter", () => {
  const items = [
    { id: "a", left: 0, width: 20 },
    { id: "empty", left: 20, width: 0 },
    { id: "b", left: 24, width: 20 },
  ];
  it("lands ahead of the item whose first half is under the pointer", () => {
    assert.equal(barItemAfter(5, items), "a");
    assert.equal(barItemAfter(15, items), "b");
    assert.equal(barItemAfter(40, items), null);
  });
});
