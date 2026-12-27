import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { doodlePlace, settleDoodle, toggleHiddenDoodle } from "./doodleState.ts";

describe("doodle state", () => {
  const winter = { id: "winter", preview: false };

  it("shows one until it is hidden, and offers it back", () => {
    assert.deepEqual(settleDoodle(null, ["winter"]), { visible: null, menu: "none" });
    assert.deepEqual(settleDoodle(winter, []), { visible: winter, menu: "hide" });
    assert.deepEqual(settleDoodle(winter, ["winter"]), { visible: null, menu: "show" });
  });

  it("shows a new one to those who hid the last", () => {
    assert.equal(settleDoodle({ id: "spring", preview: false }, ["winter"]).menu, "hide");
  });

  it("never hides a preview", () => {
    const preview = { id: "winter", preview: true };
    assert.equal(settleDoodle(preview, ["winter"]).visible, preview);
  });

  it("toggles, and forgets the oldest", () => {
    assert.deepEqual(toggleHiddenDoodle(["a"], "b"), ["a", "b"]);
    assert.deepEqual(toggleHiddenDoodle(["a", "b"], "a"), ["b"]);
    const many = Array.from({ length: 50 }, (_, i) => String(i));
    const next = toggleHiddenDoodle(many, "new");
    assert.equal(next.length, 50);
    assert.equal(next.at(-1), "new");
  });

  it("makes room for whatever else sits on the box", () => {
    assert.equal(doodlePlace({ started: false, boxHasCompany: true }), "full");
    assert.equal(doodlePlace({ started: true, boxHasCompany: false }), "over");
    assert.equal(doodlePlace({ started: true, boxHasCompany: true }), "strip");
  });
});
