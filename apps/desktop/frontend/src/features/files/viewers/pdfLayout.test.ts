import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { columnHeight, layoutPages, pageInView, pagesBetween, pageWidth, PAGE_GAP } from "./pdfLayout.ts";

const pages = layoutPages(4, 100, (i) => (i === 1 ? 0.5 : 2));

describe("pdf layout", () => {
  it("fits a page to the pane, up to a width that reads well", () => {
    assert.equal(pageWidth(624, 1), 600);
    assert.equal(pageWidth(624, 1.5), 900);
    assert.equal(pageWidth(3000, 1), 1100);
    assert.equal(pageWidth(0, 1), 0);
  });

  it("puts each page under the last, whatever its shape", () => {
    assert.deepEqual(pages.map((p) => p.top), [12, 224, 286, 498]);
    assert.equal(columnHeight(pages), 498 + 200 + PAGE_GAP);
    assert.equal(columnHeight([]), 0);
  });

  it("finds the pages in a stretch", () => {
    assert.deepEqual(pagesBetween(pages, 0, 100), [0, 0]);
    assert.deepEqual(pagesBetween(pages, 200, 300), [0, 2]);
    assert.deepEqual(pagesBetween(pages, 600, 5000), [3, 3]);
  });

  it("names the page most in view, and the last at the end", () => {
    assert.equal(pageInView(pages, 0, 150), 0);
    assert.equal(pageInView(pages, 180, 150), 1);
    assert.equal(pageInView(pages, 286, 150), 2);
    // Too short to reach the top of the pane.
    assert.equal(pageInView(layoutPages(3, 100, () => 0.5), 38, 160), 2);
    assert.equal(pageInView([], 0, 100), 0);
  });
});
