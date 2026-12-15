import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CHILDREN_INDENT_PX,
  GAP_PX,
  INDENT_PX,
  PROJECT_COLOR_TICK_PX,
  PROJECT_ICON_PX,
  PROJECT_ROW_PAD_PX,
  PROJECT_ROW_RAIL_LEFT,
  SESSION_ICON_LEFT_PX,
  TREE_ELBOW_TOP,
  TREE_ELBOW_WIDTH,
  TREE_LINE_CLASS,
  TREE_SPINE_LEFT,
  WORKTREE_GROUP_PAD_PX,
  WORKTREE_SESSION_RAIL_LEFT,
  WORKTREE_SESSIONS_PAD_PX,
  disclosureLeft,
  guideLeft,
  iconCentre,
  nestingGuides,
  railElbowWidth,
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

  it("keeps going through the last worktree when its sessions are open", () => {
    assert.deepEqual(worktreeSpine(0, 1, true), { left: TREE_SPINE_LEFT, top: 0, bottom: 16 });
    assert.deepEqual(worktreeSpine(0, 2, true), { left: TREE_SPINE_LEFT, top: 0, bottom: 0 });
  });

  it("keeps the connector light and centers it on the project tick", () => {
    assert.equal(TREE_LINE_CLASS.includes("#"), false);
    assert.match(TREE_LINE_CLASS, /^bg-foreground\//);
    const tickCenter = PROJECT_ROW_PAD_PX + PROJECT_ICON_PX / 2;
    assert.equal(PROJECT_ROW_RAIL_LEFT + 0.5, tickCenter);
    assert.equal(CHILDREN_INDENT_PX + TREE_SPINE_LEFT, PROJECT_ROW_RAIL_LEFT);
    assert.equal(PROJECT_COLOR_TICK_PX, 2);
    assert.ok(TREE_SPINE_LEFT + TREE_ELBOW_WIDTH < WORKTREE_GROUP_PAD_PX + PROJECT_ROW_PAD_PX);
  });

  it("aims a session elbow at the icon from the spine", () => {
    assert.equal(railElbowWidth(TREE_SPINE_LEFT), SESSION_ICON_LEFT_PX - TREE_SPINE_LEFT - 1);
    assert.equal(
      WORKTREE_GROUP_PAD_PX + WORKTREE_SESSIONS_PAD_PX + WORKTREE_SESSION_RAIL_LEFT,
      TREE_SPINE_LEFT
    );
    assert.ok(railElbowWidth(WORKTREE_SESSION_RAIL_LEFT) > 0);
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
