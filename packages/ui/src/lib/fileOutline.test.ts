import { it } from "node:test";
import assert from "node:assert/strict";
import { flatOutline, markdownOutline, outlineAt, type OutlineNode } from "./fileOutline.ts";

const names = (nodes: OutlineNode[], line: number) => outlineAt(nodes, line).map((s) => s.node.name);

it("goes from the outermost in, and stops where nothing holds the line", () => {
  const nodes: OutlineNode[] = [
    {
      name: "Store",
      kind: "class",
      line: 1,
      column: 1,
      endLine: 9,
      children: [{ name: "save", kind: "method", line: 3, column: 1, endLine: 6, children: [] }],
    },
  ];
  assert.deepEqual(names(nodes, 4), ["Store", "save"]);
  assert.deepEqual(names(nodes, 8), ["Store"]);
  assert.deepEqual(names(nodes, 20), []);
});

it("nests headings, and leaves out what only looks like one in a code block", () => {
  const outline = markdownOutline("# App\n\n## Setup\n```\n# not one\n```\ntext\n## Use\n");
  assert.deepEqual(names(outline, 5), ["App", "Setup"]);
  assert.deepEqual(names(outline, 8), ["App", "Use"]);
  assert.equal(outline.length, 1);
});

it("takes a declaration to last until the next where there is no language server", () => {
  const at = (name: string, line: number) => ({ name, kind: "function", line, col: 1 });
  const outline = flatOutline([at("second", 9), at("first", 3)], 20);
  assert.deepEqual([1, 5, 18].map((line) => names(outline, line)), [[], ["first"], ["second"]]);
});
