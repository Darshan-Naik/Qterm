import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  TREE_ELBOW_TOP,
  TREE_SPINE_LEFT,
  treeLineColor,
  worktreeSpine,
} from "./treeGeometry.ts";

describe("worktree connectors", () => {
  it("runs the spine through every worktree but the last", () => {
    assert.deepEqual(worktreeSpine(0, 3), { left: TREE_SPINE_LEFT, top: 0, bottom: 0 });
    assert.deepEqual(worktreeSpine(1, 3), { left: TREE_SPINE_LEFT, top: 0, bottom: 0 });
  });

  it("stops the spine at the last worktree's elbow", () => {
    assert.deepEqual(worktreeSpine(2, 3), { left: TREE_SPINE_LEFT, top: 0, height: TREE_ELBOW_TOP });
    assert.deepEqual(worktreeSpine(0, 1), { left: TREE_SPINE_LEFT, top: 0, height: TREE_ELBOW_TOP });
  });

  it("mixes the project colour at 55%", () => {
    assert.equal(treeLineColor("#60a5fa"), "color-mix(in oklab, #60a5fa 55%, transparent)");
  });
});
