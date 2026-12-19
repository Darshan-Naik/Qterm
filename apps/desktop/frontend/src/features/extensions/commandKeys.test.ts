import { test } from "node:test";
import assert from "node:assert/strict";
import { bindCommandKeys, parseKeybinding } from "./commandKeys.ts";

const idOf = (c: { key: string; metaOrCtrl?: boolean; alt?: boolean; shift?: boolean }) =>
  [c.metaOrCtrl && "mod", c.alt && "alt", c.shift && "shift", c.key].filter(Boolean).join("+");

test("parses modifiers and keys", () => {
  assert.deepEqual(parseKeybinding("Mod+Alt+9"), { key: "9", metaOrCtrl: true, alt: true, codes: ["Digit9"] });
  assert.deepEqual(parseKeybinding("Ctrl+Shift+K"), { key: "k", ctrlOnly: true, shift: true, codes: ["KeyK"] });
  assert.equal(parseKeybinding("K"), null);
  assert.equal(parseKeybinding("Mod+Hyper+K"), null);
  assert.equal(parseKeybinding("F5")?.key, "F5");
});

test("the app's own chords and earlier commands win", () => {
  const bound = bindCommandKeys(
    [
      { keybinding: "Mod+K", target: "taken" },
      { keybinding: "Mod+Alt+9", target: "first" },
      { keybinding: "Mod+Alt+9", target: "second" },
    ],
    [{ key: "k", metaOrCtrl: true }],
    idOf
  );
  assert.deepEqual(bound.map((b) => b.target), ["first"]);
});
