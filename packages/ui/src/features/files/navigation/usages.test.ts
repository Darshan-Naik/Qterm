import assert from "node:assert/strict";
import test from "node:test";
import {
  addPlaces,
  containsPlace,
  countFiles,
  filterUsages,
  isDefaultExport,
  isInImport,
  previewParts,
  type Usage,
} from "./usages.ts";

const usage = (over: Partial<Usage>): Usage => ({
  absPath: "/p/a.ts",
  label: "a.ts",
  line: 1,
  column: 1,
  text: "",
  indent: 0,
  kind: "import",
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

test("addPlaces leaves out lines already listed", () => {
  const at = (line: number, column = 1) => ({
    absPath: "/p/a.ts",
    range: { startLineNumber: line, startColumn: column, endLineNumber: line, endColumn: column },
  });
  const places = addPlaces([at(1, 4)], [at(1, 9), at(2)]);
  assert.deepEqual(places.map((p) => [p.range.startLineNumber, p.range.startColumn]), [[1, 4], [2, 1]]);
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
