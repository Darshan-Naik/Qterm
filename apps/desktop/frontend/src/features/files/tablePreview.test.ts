import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { previewKindOf } from "./fileKinds.ts";
import { parseDelimitedTable } from "./viewers/parseDelimited.ts";

describe("table preview parsing and detection", () => {
  it("recognizes csv and tsv files as table previews", () => {
    assert.equal(previewKindOf("data/report.csv"), "table");
    assert.equal(previewKindOf("metrics.TSV"), "table");
    assert.equal(previewKindOf("README.md"), "markdown");
    assert.equal(previewKindOf("index.ts"), null);
  });

  it("parses quoted CSV values with embedded commas and quotes", () => {
    const rows = parseDelimitedTable('name,note,count\n"Alice, A.","Said ""hi""",42\nBob,ok,7\n');
    assert.deepEqual(rows, [
      ["name", "note", "count"],
      ["Alice, A.", 'Said "hi"', "42"],
      ["Bob", "ok", "7"],
    ]);
  });

  it("auto-detects tab-separated values", () => {
    const rows = parseDelimitedTable("a\tb\tc\n1\t2\t3");
    assert.deepEqual(rows, [
      ["a", "b", "c"],
      ["1", "2", "3"],
    ]);
  });
});
