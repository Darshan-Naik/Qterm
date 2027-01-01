import assert from "node:assert/strict";
import { test } from "node:test";
import { SIDEBAR_MIN, TOOLS_WIDTH_MIN } from "../store/defaults.ts";
import { NARROW_MAX_PX } from "./narrow.ts";
import { placeSidebars, toggleSidebar, type SidebarWants } from "./sidebarRoom.ts";

const wants = (over: Partial<SidebarWants> = {}): SidebarWants => ({
  window: 1280,
  leftWidth: 240,
  rightWidth: 280,
  leftOpen: true,
  rightOpen: true,
  override: null,
  ...over,
});
const places = (over: Partial<SidebarWants>) => {
  const { left, right } = placeSidebars(wants(over));
  return `${left} ${right}`;
};

test("the right sidebar gives way first, then the left", () => {
  assert.equal(places({}), "inline inline");
  assert.equal(places({ window: 980 }), "inline inline");
  assert.equal(places({ window: 979 }), "inline hidden");
  assert.equal(places({ window: 700 }), "inline hidden");
  assert.equal(places({ window: 699 }), "hidden hidden");
});

test("one alone only needs room for itself", () => {
  assert.equal(places({ window: 740, leftOpen: false }), "hidden inline");
  assert.equal(places({ window: 739, leftOpen: false }), "hidden hidden");
});

test("a closed sidebar stays closed however wide the window", () => {
  assert.equal(places({ rightOpen: false }), "inline hidden");
});

test("opening the right one in a narrow window puts it in the left one's place", () => {
  const narrow = wants({ window: 800, rightOpen: false });
  const { open, override } = toggleSidebar(narrow, "right");
  assert.deepEqual([open, override], [true, { side: "right", fromClosed: true }]);
  const after = { ...narrow, rightOpen: true, override };
  assert.equal(places(after), "hidden inline");
  // Put away again: closed as it was, and the left one is back.
  assert.deepEqual(toggleSidebar(after, "right"), { open: false, override: null });
  assert.equal(places({ ...narrow, override: null }), "inline hidden");
});

test("one that only stepped aside stays open when it is put away", () => {
  const narrow = wants({ window: 800 });
  const { override } = toggleSidebar(narrow, "right");
  assert.deepEqual(override, { side: "right", fromClosed: false });
  assert.deepEqual(toggleSidebar({ ...narrow, override }, "right"), { open: true, override: null });
});

test("with no room beside it, it lies over the workspace", () => {
  const tiny = wants({ window: 600 });
  const { override } = toggleSidebar(tiny, "left");
  assert.equal(places({ window: 600, override }), "drawer hidden");
});

test("showing the left one again needs no override when it fits alone", () => {
  const narrow = wants({ window: 800, override: { side: "right", fromClosed: false } });
  assert.equal(places(narrow), "hidden inline");
  assert.deepEqual(toggleSidebar(narrow, "left"), { open: true, override: null });
});

test("zen mode shows neither, but the one asked for", () => {
  assert.equal(places({ zen: true }), "hidden hidden");
  const { open, override } = toggleSidebar(wants({ zen: true }), "left");
  assert.deepEqual([open, override], [true, { side: "left", fromClosed: false }]);
  assert.equal(places({ zen: true, override }), "inline hidden");
  // Put away again, it is still open for when zen mode is left.
  assert.deepEqual(toggleSidebar(wants({ zen: true, override }), "left"), { open: true, override: null });
  assert.equal(placeSidebars(wants({ override })).override, null);
});

test("an override ends once everything fits, or its sidebar is closed", () => {
  const override = { side: "right" as const, fromClosed: false };
  assert.equal(placeSidebars(wants({ override })).override, null);
  assert.equal(placeSidebars(wants({ window: 800, rightOpen: false, override })).override, null);
});

test("on a phone either lies over the one pane, however slim it is, and only when asked for", () => {
  const phone = { window: NARROW_MAX_PX, leftWidth: SIDEBAR_MIN, rightWidth: TOOLS_WIDTH_MIN };
  assert.equal(places(phone), "hidden hidden");
  assert.equal(places({ ...phone, override: { side: "left", fromClosed: false } }), "drawer hidden");
  assert.equal(places({ ...phone, override: { side: "right", fromClosed: false } }), "hidden drawer");
});
