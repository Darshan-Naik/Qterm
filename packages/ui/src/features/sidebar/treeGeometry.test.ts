import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  GAP_PX,
  INDENT_PX,
  TREE_ELBOW_TOP,
  TREE_SPINE_LEFT,
  disclosureLeft,
  guideLeft,
  iconCentre,
  nestingGuides,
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

describe("nesting guides", () => {
  it("has no lines at the root", () => {
    assert.deepEqual(nestingGuides(0, [], false), []);
  });

  it("hangs a child's line under its parent's icon", () => {
    assert.equal(guideLeft(1), iconCentre(0) - 0.5);
    assert.equal(guideLeft(2), iconCentre(1) - 0.5);
    assert.equal(iconCentre(2), 2 * INDENT_PX + 18);
  });

  it("stops a last child's line at the elbow", () => {
    const [own, elbow] = nestingGuides(1, [false], false);
    assert.equal(own.kind, "own");
    assert.equal(own.height, `calc(50% + ${GAP_PX}px)`);
    assert.equal(elbow.kind, "elbow");
    if (elbow.kind === "elbow") {
      assert.equal(elbow.left, guideLeft(1));
      assert.equal(elbow.left + elbow.width, INDENT_PX);
    }
  });

  it("runs a middle child's line the full height", () => {
    const [own] = nestingGuides(1, [true], false);
    assert.equal(own.height, `calc(100% + ${GAP_PX * 2}px)`);
    assert.equal(own.top, -GAP_PX);
  });

  it("passes ancestors' lines through only where they continue", () => {
    const segs = nestingGuides(3, [true, false, false], false);
    const pass = segs.filter((s) => s.kind === "pass");
    assert.equal(pass.length, 1);
    assert.equal(pass[0].left, guideLeft(1));
  });

  it("leaves the elbow to the disclosure triangle", () => {
    const segs = nestingGuides(1, [false], true);
    assert.ok(segs.every((s) => s.kind !== "elbow"));
    assert.equal(disclosureLeft(1) + 8, iconCentre(1));
  });
});
