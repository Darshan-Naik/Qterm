import assert from "node:assert/strict";
import { test } from "node:test";
import { isNewLine } from "./touchEnter.ts";

const key = (key: string, over = {}) => ({ key, metaKey: false, ctrlKey: false, ...over });

test("under a finger Enter is a new line, unless a menu is there to pick from", () => {
  assert.equal(isNewLine(key("Enter"), false), true);
  assert.equal(isNewLine(key("Enter"), true), false);
  assert.equal(isNewLine(key("a"), false), false);
});

test("a keyboard joined to it still sends with its own key", () => {
  assert.equal(isNewLine(key("Enter", { metaKey: true }), false), false);
  assert.equal(isNewLine(key("Enter", { ctrlKey: true }), false), false);
});
