import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { keepsFollowing } from "./followScroll.ts";

describe("following a chat", () => {
  it("lets go at the smallest move up, inside the margin too", () => {
    assert.equal(keepsFollowing({ top: 990, before: 1000, fromBottom: 10 }, true), false);
  });
  it("holds on when the page grew under it", () => {
    assert.equal(keepsFollowing({ top: 1000, before: 1000, fromBottom: 400 }, true), true);
  });
  it("holds on when the page shrank and took the view with it", () => {
    assert.equal(keepsFollowing({ top: 700, before: 1000, fromBottom: 0 }, true), true);
  });
  it("resumes near the bottom, and not before", () => {
    assert.equal(keepsFollowing({ top: 900, before: 800, fromBottom: 100 }, false), false);
    assert.equal(keepsFollowing({ top: 960, before: 900, fromBottom: 40 }, false), true);
  });
});
