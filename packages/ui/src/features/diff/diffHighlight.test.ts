import { test } from "node:test";
import assert from "node:assert/strict";
import { diffSides, mergeSides, splitColorized } from "./diffHighlight.ts";
import type { DiffLine } from "./parseDiff.ts";

const line = (kind: DiffLine["kind"], text: string): DiffLine => ({ kind, oldNo: null, newNo: null, text });

test("diffSides colours each side from its own lines", () => {
  const lines = [line("hunk", "@@"), line("context", "a"), line("del", "b"), line("add", "c"), line("context", "d")];
  assert.deepEqual(diffSides(lines), { oldSide: [1, 2, 4], newSide: [1, 3, 4] });
});

test("mergeSides takes removed rows from the old side, the rest from the new", () => {
  const lines = [line("context", "a"), line("del", "b"), line("add", "c")];
  const html = mergeSides(lines, [0, 1], [0, 2], ["A-old", "B-old"], ["A-new", "C-new"]);
  assert.deepEqual([...html.entries()], [[1, "B-old"], [0, "A-new"], [2, "C-new"]]);
});

test("splitColorized splits rows and refuses unexpected markup", () => {
  const html = '<div class="monaco-tokenized-source"><span class="mtk1">a&nbsp;b</span><br/><span class="mtk2">c</span><br/></div>';
  const rows = splitColorized(html, 2);
  assert.ok(rows);
  assert.equal(rows.length, 2);
  assert.ok(rows[0].includes("a b"));
  assert.equal(splitColorized('<span>a</span><img src=x onerror=1>', 1), null);
  assert.equal(splitColorized("<span>a</span><br/><span>b</span><br/><span>c</span>", 2), null);
});
