import assert from "node:assert/strict";
import { test } from "node:test";
import { leaf, setSplitSize, splitPane } from "../../../store/splits.ts";
import { groupBoxes } from "./groupBoxes.ts";

test("groups and dividers take their share of the panel, however deep", () => {
  const a = leaf("a");
  const b = leaf("b");
  const c = leaf("c");
  let tree = splitPane(a, a.id, "horizontal", "b", "after", b);
  tree = splitPane(tree, b.id, "vertical", "c", "before", c);
  tree = setSplitSize(tree, tree.id, 0.25);
  const { groups, splits } = groupBoxes(tree);
  assert.deepEqual(Object.fromEntries(groups.map((g) => [g.pane.sessionId, g.box])), {
    a: { left: 0, top: 0, width: 0.25, height: 1 },
    c: { left: 0.25, top: 0, width: 0.75, height: 0.5 },
    b: { left: 0.25, top: 0.5, width: 0.75, height: 0.5 },
  });
  assert.deepEqual(splits.map((s) => s.box), [
    { left: 0, top: 0, width: 1, height: 1 },
    { left: 0.25, top: 0, width: 0.75, height: 1 },
  ]);
});
