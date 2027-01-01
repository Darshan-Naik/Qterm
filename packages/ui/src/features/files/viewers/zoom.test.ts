import assert from "node:assert/strict";
import test from "node:test";
import { fitScale, PADDING, scrollFor, toggledScale } from "./zoom.ts";

test("fitScale shrinks to the tighter side and never enlarges", () => {
  assert.equal(fitScale({ w: 1000, h: 100 }, { w: 500 + 2 * PADDING, h: 500 }), 0.5);
  assert.equal(fitScale({ w: 100, h: 1000 }, { w: 500, h: 250 + 2 * PADDING }), 0.25);
  assert.equal(fitScale({ w: 16, h: 16 }, { w: 500, h: 500 }), 1);
  assert.equal(fitScale({ w: 0, h: 0 }, { w: 500, h: 500 }), 1);
});

test("scrollFor keeps the point under the pointer", () => {
  // 1000 px picture in a 500 px pane, zoomed 1 -> 2 about its pixel 300.
  const scroll = 184;
  const at = 300 + PADDING - scroll;
  const next = scrollFor({ image: 1000, pane: 500, scroll, at, from: 1, to: 2 });
  assert.equal(next + at - PADDING, 600);
});

test("scrollFor starts from a centred picture and never goes negative", () => {
  // 100 px in a 500 px pane sits at 200; its middle stays in the middle.
  assert.equal(scrollFor({ image: 100, pane: 500, scroll: 0, at: 250, from: 1, to: 10 }), 500 + PADDING - 250);
  assert.equal(scrollFor({ image: 100, pane: 500, scroll: 0, at: 250, from: 2, to: 1 }), 0);
});

test("toggledScale", () => {
  assert.equal(toggledScale(0.5, 0.5), 1);
  assert.equal(toggledScale(3, 0.5), 0.5);
  assert.equal(toggledScale(1, 1), 2);
});
