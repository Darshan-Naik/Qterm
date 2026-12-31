import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { flattenSessionTree } from "./flattenSessionTree.ts";
import type { SessionNode } from "./groupProjectSessions.ts";

function n(id: string, children: SessionNode[] = []): SessionNode {
  return { session: { id, name: id, projectId: "p", cwd: "/r" }, children };
}

// a
// ├ b
// │ └ d
// └ c
// e
const forest = [n("a", [n("b", [n("d")]), n("c")]), n("e")];

describe("flattenSessionTree", () => {
  it("lists rows depth-first with depth and trail", () => {
    const rows = flattenSessionTree(forest, new Set());
    assert.deepEqual(
      rows.map((r) => [r.session.id, r.depth, r.trail, r.childCount]),
      [
        ["a", 0, [], 2],
        ["b", 1, [true], 1],
        ["d", 2, [true, false], 0],
        ["c", 1, [false], 0],
        ["e", 0, [], 0],
      ]
    );
  });

  it("hides a folded parent's children but keeps its count", () => {
    const rows = flattenSessionTree(forest, new Set(["a"]));
    assert.deepEqual(rows.map((r) => r.session.id), ["a", "e"]);
    assert.equal(rows[0].folded, true);
    assert.equal(rows[0].childCount, 2);
  });

  it("hangs the whole forest one level in, under a row of another kind", () => {
    const rows = flattenSessionTree(forest, new Set(["a"]), 1);
    assert.deepEqual(
      rows.map((r) => [r.session.id, r.depth, r.trail]),
      [
        ["a", 1, [true]],
        ["e", 1, [false]],
      ]
    );
  });

  it("ignores a fold on a row with no children", () => {
    const rows = flattenSessionTree(forest, new Set(["e"]));
    assert.equal(rows.at(-1)?.folded, false);
  });
});
