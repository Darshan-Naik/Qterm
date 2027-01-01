import assert from "node:assert/strict";
import { test } from "node:test";
import {
  GESTURE_WINDOW_MS,
  keyGesture,
  PANEL_FOCUS_CONTROLS,
  pointerGesture,
  shouldFocusPanel,
  type FocusFacts,
} from "./panelFocusRules.ts";

const facts = (over: Partial<FocusFacts> = {}): FocusFacts => ({
  reason: "activate",
  force: false,
  windowVisible: true,
  overlayOpen: false,
  panelInert: false,
  gesture: "navigate",
  gestureAgeMs: 50,
  clickedInPanel: false,
  dragging: false,
  hasSelection: false,
  focusInPanel: false,
  typingElsewhere: false,
  ...over,
});

test("a tab the user went to takes the keyboard", () => {
  assert.equal(shouldFocusPanel(facts()), true);
});

test("a tab that came forward by itself never does", () => {
  assert.equal(shouldFocusPanel(facts({ gesture: "none", gestureAgeMs: Infinity })), false);
  assert.equal(shouldFocusPanel(facts({ gesture: "typing" })), false);
  assert.equal(shouldFocusPanel(facts({ gestureAgeMs: GESTURE_WINDOW_MS + 1 })), false);
});

test("what the user is in the middle of is left alone", () => {
  for (const over of [
    { typingElsewhere: true },
    { hasSelection: true },
    { clickedInPanel: true },
    { focusInPanel: true },
    { dragging: true },
    { overlayOpen: true },
    { panelInert: true },
    { windowVisible: false },
  ]) {
    assert.equal(shouldFocusPanel(facts(over)), false, JSON.stringify(over));
  }
});

test("asked for outright, only an overlay, a drag or a hidden window holds it back", () => {
  const force = { force: true, gesture: "none" as const, typingElsewhere: true, hasSelection: true };
  assert.equal(shouldFocusPanel(facts(force)), true);
  assert.equal(shouldFocusPanel(facts({ ...force, overlayOpen: true })), false);
  assert.equal(shouldFocusPanel(facts({ ...force, dragging: true })), false);
});

test("the first tab takes it without a gesture", () => {
  assert.equal(shouldFocusPanel(facts({ reason: "launch", gesture: "none" })), true);
  assert.equal(shouldFocusPanel(facts({ reason: "launch", typingElsewhere: true })), false);
});

const key = (key: string, mods: Partial<{ metaKey: boolean; ctrlKey: boolean; altKey: boolean }> = {}) => ({
  key,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  ...mods,
});

test("keys: shortcuts and Return go places, typing and editing don't", () => {
  assert.equal(keyGesture(key("Meta", { metaKey: true }), true, false), null);
  assert.equal(keyGesture(key("1", { metaKey: true }), true, false), "navigate");
  assert.equal(keyGesture(key("v", { metaKey: true }), true, false), "typing");
  assert.equal(keyGesture(key("c", { metaKey: true }), false, false), null);
  assert.equal(keyGesture(key("ArrowLeft", { altKey: true }), true, false), "typing");
  assert.equal(keyGesture(key("Enter"), true, true), "navigate");
  assert.equal(keyGesture(key("Enter"), true, false), "typing");
  assert.equal(keyGesture(key("Enter"), false, false), "navigate");
  assert.equal(keyGesture(key("h"), true, false), "typing");
  assert.equal(keyGesture(key("Escape"), false, false), null);
});

test("presses: a right-click goes nowhere", () => {
  const press = { button: 0, onResizeHandle: false, inField: false, onControl: false };
  assert.equal(pointerGesture({ ...press, button: 2, onControl: true }), null);
  assert.equal(pointerGesture({ ...press, onControl: true }), "navigate");
  assert.equal(pointerGesture({ ...press, onResizeHandle: true, onControl: true }), "drag");
  assert.equal(pointerGesture({ ...press, inField: true, onControl: true }), "typing");
  assert.equal(pointerGesture(press), "panel-click");
});

test("tree rows count as navigation controls", () => {
  assert.ok(PANEL_FOCUS_CONTROLS.split(",").includes('[role="treeitem"]'));
});
