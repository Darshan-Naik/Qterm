import assert from "node:assert/strict";
import test from "node:test";
import {
  containsPlace,
  countFiles,
  filterUsages,
  isDefaultExport,
  isInImport,
  isLazyLine,
  labelIn,
  mergeUsages,
  onlyUsage,
  previewParts,
  splitUsages,
  type Usage,
} from "./usages.ts";

const usage = (over: Partial<Usage>): Usage => ({
  absPath: "/p/a.ts",
  label: "a.ts",
  line: 1,
  column: 1,
  text: "",
  indent: 0,
  kind: "reference",
  ...over,
});

test("containsPlace takes both ends of the range", () => {
  const range = { startLineNumber: 2, startColumn: 7, endLineNumber: 2, endColumn: 12 };
  assert.equal(containsPlace(range, { lineNumber: 2, column: 7 }), true);
  assert.equal(containsPlace(range, { lineNumber: 2, column: 12 }), true);
  assert.equal(containsPlace(range, { lineNumber: 2, column: 6 }), false);
  assert.equal(containsPlace(range, { lineNumber: 2, column: 13 }), false);
  assert.equal(containsPlace(range, { lineNumber: 3, column: 8 }), false);
});

test("labelIn shortens only paths under the root", () => {
  assert.equal(labelIn("/p/", "/p/src/a.ts"), "src/a.ts");
  assert.equal(labelIn("/p", "/pq/a.ts"), "/pq/a.ts");
  assert.equal(labelIn("", "/a.ts"), "/a.ts");
});

test("isDefaultExport sees inline, named and wrapped exports", () => {
  assert.equal(isDefaultExport("", "export default function Panel() {", "Panel"), true);
  assert.equal(isDefaultExport("const Panel = 1;\nexport default Panel;", "const Panel = 1;", "Panel"), true);
  assert.equal(isDefaultExport("export default memo(forwardRef(Panel));", "", "Panel"), true);
  assert.equal(isDefaultExport("export default Panels;", "", "Panel"), false);
  assert.equal(isDefaultExport("export const Panel = 1;", "export const Panel = 1;", "Panel"), false);
});

test("isInImport follows a list up to its import", () => {
  const lines = ["import {", "  Card,", "  type Panel as P,", '} from "./ui";', "", "const {", "  a,", "} = b;", 'const x = import("./x");'];
  assert.deepEqual(lines.map((_, i) => isInImport(lines, i)), [true, true, true, true, false, false, false, false, false]);
});

test("isLazyLine", () => {
  assert.equal(isLazyLine('const P = React.lazy(() => import("./P"));'), true);
  assert.equal(isLazyLine('import P from "./P";'), false);
});

test("mergeUsages leaves out lines already listed", () => {
  const merged = mergeUsages([usage({ line: 1 })], [usage({ line: 1, kind: "lazy" }), usage({ line: 2, kind: "lazy" })]);
  assert.deepEqual(merged.map((u) => [u.line, u.kind]), [[1, "reference"], [2, "lazy"]]);
});

test("splitUsages sets the declaration and the searched line apart", () => {
  const all = [usage({ line: 1 }), usage({ line: 5, kind: "declaration" }), usage({ line: 9 })];
  const { usages, own } = splitUsages(all, { absPath: "/p/a.ts", line: 1 });
  assert.deepEqual(usages.map((u) => u.line), [9]);
  assert.deepEqual(own.map((u) => [u.line, u.kind]), [[1, "declaration"], [5, "declaration"]]);
});

test("onlyUsage counts lines, not matches", () => {
  assert.equal(onlyUsage([]), null);
  assert.equal(onlyUsage([usage({ column: 3 }), usage({ column: 9 })])?.column, 3);
  assert.equal(onlyUsage([usage({}), usage({ line: 2 })]), null);
});

test("filterUsages matches words across path and line", () => {
  const all = [usage({ label: "src/a.ts", text: "open(Panel)" }), usage({ label: "src/b.ts", text: "close()" })];
  assert.equal(filterUsages(all, " ").length, 2);
  assert.deepEqual(filterUsages(all, "a.ts panel").map((u) => u.label), ["src/a.ts"]);
});

test("countFiles", () => {
  assert.equal(countFiles([usage({}), usage({ line: 2 }), usage({ absPath: "/p/b.ts" })]), 2);
});

test("previewParts allows for the indent taken off", () => {
  const u = usage({ text: "call(Panel);", indent: 4, column: 10, endColumn: 15 });
  assert.deepEqual(previewParts(u), { before: "call(", name: "Panel", after: ");" });
  assert.equal(previewParts(usage({ text: "x", column: 40, endColumn: 45 })).name, "");
  assert.equal(previewParts(usage({ text: "x" })).before, "x");
});
