import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildFileTree, compactTree, flattenTree } from "./fileTree.ts";

const files = [
  { path: "src/features/git/GitPanel.tsx" },
  { path: "src/features/git/types.ts" },
  { path: "src/lib/utils.ts" },
  { path: "README.md" },
];

describe("fileTree", () => {
  it("puts folders first and gathers files under each folder", () => {
    const tree = buildFileTree(files);
    assert.deepEqual(
      tree.map((n) => n.name),
      ["src", "README.md"]
    );
    const src = tree[0];
    assert.equal(src.kind, "dir");
    if (src.kind === "dir") assert.equal(src.files.length, 3);
  });

  it("compacts single-folder chains", () => {
    const tree = compactTree(buildFileTree(files));
    const src = tree[0];
    assert.equal(src.kind === "dir" && src.name, "src");
    const inner = src.kind === "dir" ? src.children.map((c) => c.name) : [];
    assert.deepEqual(inner, ["features/git", "lib"]);
    const git = src.kind === "dir" ? src.children[0] : null;
    assert.equal(git?.path, "src/features/git");
  });

  it("flattens with depth and hides collapsed folders", () => {
    const tree = compactTree(buildFileTree(files));
    const open = flattenTree(tree, new Set());
    assert.deepEqual(
      open.map((r) => `${r.depth}:${r.node.name}`),
      ["0:src", "1:features/git", "2:GitPanel.tsx", "2:types.ts", "1:lib", "2:utils.ts", "0:README.md"]
    );
    const closed = flattenTree(tree, new Set(["src/features/git"]));
    assert.equal(closed.length, 5);
  });
});
