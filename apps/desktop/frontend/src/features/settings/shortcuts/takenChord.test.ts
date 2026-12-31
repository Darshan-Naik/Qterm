import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { takenBy, type ShortcutHolders } from "./takenChord.ts";

const none: ShortcutHolders = { keybindings: {}, system: [], snippets: [], extensions: [] };
const mod = (key: string, more = {}) => ({ key, metaOrCtrl: true, ...more });

describe("takenBy", () => {
  it("is nobody for free keys, and for the command's own", () => {
    assert.equal(takenBy(mod("9", { shift: true, alt: true }), "quickOpen", none), null);
    assert.equal(takenBy(mod("p"), "quickOpen", none), null);
  });

  it("names the command that has them, wherever the user put it", () => {
    assert.equal(takenBy(mod("p"), "newChat", none)?.shortcut, "quickOpen");
    const moved = { ...none, keybindings: { quickOpen: [mod("9", { alt: true })] } };
    assert.equal(takenBy(mod("p"), "newChat", moved), null);
    assert.equal(takenBy(mod("9", { alt: true }), "newChat", moved)?.label, "Quick open");
  });

  it("knows of keys that aren't the app's commands", () => {
    const chord = mod("9", { alt: true });
    for (const kind of ["system", "snippets", "extensions"] as const) {
      const taken = takenBy(chord, "newChat", { ...none, [kind]: [{ label: kind, chord }] });
      assert.equal(taken?.label, kind);
      assert.equal(taken?.shortcut, undefined);
    }
    // Format document, which only the editor answers to.
    assert.equal(takenBy({ key: "F12" }, "newChat", none)?.label, "Go to definition");
  });
});
