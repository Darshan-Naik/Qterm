import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { shortcutYieldsToFocus, type ShortcutYieldContext } from "./yield.ts";

const base = (over: Partial<ShortcutYieldContext>): ShortcutYieldContext => ({
  id: "navigateBack",
  key: "ArrowLeft",
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  inTerminal: false,
  inMonaco: false,
  inMonacoFind: false,
  inTextField: false,
  ...over,
});

describe("shortcutYieldsToFocus", () => {
  it("yields Option+Left/Right for word movement inside text fields, editors, and terminals", () => {
    assert.equal(shortcutYieldsToFocus(base({ id: "navigateBack", key: "ArrowLeft", altKey: true, inTextField: true })), true);
    assert.equal(shortcutYieldsToFocus(base({ id: "navigateForward", key: "ArrowRight", altKey: true, inTerminal: true })), true);
    assert.equal(shortcutYieldsToFocus(base({ id: "navigateBack", key: "ArrowLeft", altKey: true, inMonaco: true })), true);
    // Outside text controls, Option+Left still navigates back.
    assert.equal(shortcutYieldsToFocus(base({ id: "navigateBack", key: "ArrowLeft", altKey: true })), false);
    // Rebound Cmd+Left still navigates back even inside a text field.
    assert.equal(shortcutYieldsToFocus(base({ id: "navigateBack", key: "ArrowLeft", metaKey: true, inTextField: true })), false);
  });

  it("yields Cmd+K to clear inside a terminal", () => {
    assert.equal(shortcutYieldsToFocus(base({ id: "searchSessions", key: "k", metaKey: true, inTerminal: true })), true);
    assert.equal(shortcutYieldsToFocus(base({ id: "searchSessions", key: "k", metaKey: true, inTerminal: false })), false);
  });

  it("yields Monaco comment, replace, and find-previous shortcuts", () => {
    assert.equal(shortcutYieldsToFocus(base({ id: "openShortcuts", key: "/", metaKey: true, inMonaco: true })), true);
    assert.equal(shortcutYieldsToFocus(base({ id: "sidebarSearch", key: "f", metaKey: true, altKey: true, inMonaco: true })), true);
    assert.equal(shortcutYieldsToFocus(base({ id: "gitToolkit", key: "g", metaKey: true, shiftKey: true, inMonacoFind: true })), true);
    assert.equal(shortcutYieldsToFocus(base({ id: "gitToolkit", key: "g", metaKey: true, shiftKey: true, inMonaco: true })), false);
  });
});
