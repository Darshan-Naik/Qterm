import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { keepsFollowing } from "./followScroll.ts";

const move = (top: number, before: number, fromBottom: number, byReader = false, resized = false) => ({
  top,
  before,
  fromBottom,
  byReader,
  resized,
});

describe("following a chat", () => {
  it("lets go at the reader's smallest move up", () => {
    assert.equal(keepsFollowing(move(990, 1000, 10, true), true), false);
  });
  it("holds on when a line swapped for another nudges the page", () => {
    assert.equal(keepsFollowing(move(798, 821, 23), true), true);
  });
  it("holds on when rows turned out shorter and the list moved itself", () => {
    assert.equal(keepsFollowing(move(500, 640, 95, false, true), true), true);
    assert.equal(keepsFollowing(move(500, 640, 95, true, true), true), false);
  });
  it("lets go of a long move up while nothing changed", () => {
    assert.equal(keepsFollowing(move(200, 1000, 800), true), false);
  });
  it("holds on when the page grew under it", () => {
    assert.equal(keepsFollowing(move(1000, 1000, 400), true), true);
  });
  it("holds on when the page shrank and took the view with it", () => {
    assert.equal(keepsFollowing(move(700, 1000, 0), true), true);
  });
  it("doesn't pull back a scroll still coasting up", () => {
    assert.equal(keepsFollowing(move(970, 990, 30), false), false);
  });
  it("resumes near the bottom, and not before", () => {
    assert.equal(keepsFollowing(move(900, 800, 100, true), false), false);
    assert.equal(keepsFollowing(move(960, 900, 40, true), false), true);
  });
});
