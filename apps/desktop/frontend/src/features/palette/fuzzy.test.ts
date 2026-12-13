import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseGlobs, scoreText, searchPaths, splitLineSuffix } from "./fuzzy.ts";

describe("fuzzy paths", () => {
  it("matches across segments and rejects the rest", () => {
    assert.equal(searchPaths("ordcon", ["orders/constants.ts"]).length, 1);
    assert.equal(searchPaths("xyz", ["orders/constants.ts"]).length, 0);
  });

  it("prefers a run in the name", () => {
    const hits = searchPaths("main", ["my_aside_index.ts", "src/main.ts"]);
    assert.equal(hits[0].item, "src/main.ts");
  });
});

describe("searchPaths", () => {
  const paths = [
    "src/components/Button.tsx",
    "src/components/button/index.ts",
    "docs/buttons-guide.md",
    "src/lib/utils.ts",
    "src/features/files/FileTree.tsx",
  ];

  it("ranks a file-name hit over a folder hit", () => {
    const hits = searchPaths("button", paths);
    assert.equal(hits[0].item, "src/components/Button.tsx");
    assert.ok(hits.some((h) => h.item === "src/components/button/index.ts"));
    assert.ok(!hits.some((h) => h.item === "src/lib/utils.ts"));
  });

  it("needs every word to match", () => {
    const hits = searchPaths("files tree", paths);
    assert.deepEqual(hits.map((h) => h.item), ["src/features/files/FileTree.tsx"]);
  });

  it("matches along the path when there's a slash", () => {
    const hits = searchPaths("lib/ut", paths);
    assert.equal(hits[0].item, "src/lib/utils.ts");
  });

  it("returns positions in the whole path", () => {
    const [hit] = searchPaths("utils", ["src/lib/utils.ts"]);
    assert.deepEqual(hit.indexes, [8, 9, 10, 11, 12]);
  });

  it("keeps order for an empty query and honours the limit", () => {
    assert.deepEqual(searchPaths("", paths, 2).map((h) => h.item), paths.slice(0, 2));
    assert.equal(searchPaths("s", paths, 3).length, 3);
  });
});

describe("helpers", () => {
  it("scores labels", () => {
    assert.ok(scoreText("dev srv", "dev server"));
    assert.equal(scoreText("zz", "dev server"), null);
  });

  it("splits a line suffix", () => {
    assert.deepEqual(splitLineSuffix("app.ts:42"), { query: "app.ts", line: 42, column: undefined });
    assert.deepEqual(splitLineSuffix("app.ts:42:7"), { query: "app.ts", line: 42, column: 7 });
    assert.deepEqual(splitLineSuffix("app.ts"), { query: "app.ts" });
    assert.deepEqual(splitLineSuffix(":42"), { query: ":42" });
  });

  it("parses globs", () => {
    assert.deepEqual(parseGlobs(" *.ts, src/** ,,"), ["*.ts", "src/**"]);
  });
});
