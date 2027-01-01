import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { beginLayoutSlide, isLayoutSliding, onLayoutSlideEnd } from "./layoutSlide.ts";

describe("layout slides", () => {
  it("tells once, when the last of several ends", () => {
    let told = 0;
    const off = onLayoutSlideEnd(() => told++);
    const left = beginLayoutSlide();
    const right = beginLayoutSlide();
    left();
    left();
    assert.equal(isLayoutSliding(), true);
    assert.equal(told, 0);
    right();
    assert.equal(isLayoutSliding(), false);
    assert.equal(told, 1);
    off();
    beginLayoutSlide()();
    assert.equal(told, 1);
  });

  it("ends by itself when nobody says so", async () => {
    beginLayoutSlide(5);
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(isLayoutSliding(), false);
  });
});
