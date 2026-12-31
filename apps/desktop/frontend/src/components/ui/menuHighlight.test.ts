import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { computeHighlightRect } from "./menuHighlight.ts";

describe("computeHighlightRect", () => {
  it("computes unzoomed item coordinates inside a scrolled container", () => {
    const rect = computeHighlightRect(
      {
        rect: { top: 100, left: 50, width: 200, height: 300 },
        offsetWidth: 200,
        offsetHeight: 300,
        clientTop: 1,
        clientLeft: 1,
        scrollTop: 40,
        scrollLeft: 0,
      },
      { top: 112, left: 55, width: 190, height: 28 },
      false,
    );
    assert.deepEqual(rect, { top: 51, left: 4, width: 190, height: 28, destructive: false });
  });

  it("cancels 125% zoom so the highlight matches layout px", () => {
    const z = 1.25;
    const rect = computeHighlightRect(
      {
        rect: { top: 100, left: 50, width: 200 * z, height: 300 * z },
        offsetWidth: 200,
        offsetHeight: 300,
        clientTop: 1,
        clientLeft: 1,
        scrollTop: 0,
        scrollLeft: 0,
      },
      { top: 100 + 45 * z, left: 50 + 5 * z, width: 190 * z, height: 28 * z },
      true,
    );
    assert.deepEqual(rect, { top: 44, left: 4, width: 190, height: 28, destructive: true });
  });

  it("cancels 80% zoom combined with an opening 0.95 scale animation", () => {
    const factor = 0.8 * 0.95;
    const rect = computeHighlightRect(
      {
        rect: { top: 20, left: 10, width: 240 * factor, height: 200 * factor },
        offsetWidth: 240,
        offsetHeight: 200,
        clientTop: 1,
        clientLeft: 1,
        scrollTop: 12,
        scrollLeft: 0,
      },
      { top: 20 + 61 * factor, left: 10 + 5 * factor, width: 230 * factor, height: 28 * factor },
      false,
    );
    assert.ok(Math.abs(rect.top - 72) < 1e-6);
    assert.ok(Math.abs(rect.left - 4) < 1e-6);
    assert.ok(Math.abs(rect.width - 230) < 1e-6);
    assert.ok(Math.abs(rect.height - 28) < 1e-6);
  });
});
