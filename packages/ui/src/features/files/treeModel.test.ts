import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  baseName,
  flattenVisible,
  folderFor,
  invalidName,
  isAncestorOf,
  joinPath,
  parentOf,
  remapPath,
  rowIndex,
  stemEnd,
} from "./treeModel.ts";
import type { DirEntry } from "./types.ts";

const file = (path: string): DirEntry => ({ name: baseName(path), path, kind: "file" });
const dir = (path: string): DirEntry => ({ name: baseName(path), path, kind: "dir" });

describe("tree paths", () => {
  it("splits and joins", () => {
    assert.equal(parentOf("a/b/c.ts"), "a/b");
    assert.equal(parentOf("c.ts"), "");
    assert.equal(baseName("a/b/c.ts"), "c.ts");
    assert.equal(joinPath("", "x"), "x");
    assert.equal(joinPath("a", "x"), "a/x");
  });

  it("knows ancestors", () => {
    assert.ok(isAncestorOf("src", "src/app.ts"));
    assert.ok(isAncestorOf("src", "src"));
    assert.ok(!isAncestorOf("src", "src2/app.ts"));
  });

  it("selects the stem", () => {
    assert.equal(stemEnd("app.test.ts"), 3);
    assert.equal(stemEnd(".env"), 4);
    assert.equal(stemEnd("Makefile"), 8);
  });

  it("finds an action's folder", () => {
    assert.equal(folderFor(dir("src/lib")), "src/lib");
    assert.equal(folderFor(file("src/lib/a.ts")), "src/lib");
    assert.equal(folderFor(null), "");
  });

  it("validates names", () => {
    assert.equal(invalidName("ok.ts"), null);
    assert.ok(invalidName(""));
    assert.ok(invalidName("a/b"));
    assert.ok(invalidName(".."));
  });

  it("remaps moved paths", () => {
    assert.equal(remapPath("src/a/x.ts", "src/a", "lib/a"), "lib/a/x.ts");
    assert.equal(remapPath("src/ab/x.ts", "src/a", "lib/a"), "src/ab/x.ts");
  });
});

describe("flattenVisible", () => {
  const root = [dir("src"), file("README.md")];
  const children = { src: [dir("src/lib"), file("src/main.ts")], "src/lib": [file("src/lib/util.ts")] };

  it("lists open folders depth first", () => {
    const rows = flattenVisible(root, children, new Set(["src", "src/lib"]));
    assert.deepEqual(
      rows.map((r) => `${r.depth}:${r.entry.path}`),
      ["0:src", "1:src/lib", "2:src/lib/util.ts", "1:src/main.ts", "0:README.md"],
    );
    assert.equal(rowIndex(rows, "src/main.ts"), 3);
  });

  it("hides closed folders' children", () => {
    const rows = flattenVisible(root, children, new Set());
    assert.deepEqual(rows.map((r) => r.entry.path), ["src", "README.md"]);
  });

  it("filters and keeps the way to a match", () => {
    const rows = flattenVisible(root, children, new Set(["src", "src/lib"]), "util");
    assert.deepEqual(rows.map((r) => r.entry.path), ["src", "src/lib", "src/lib/util.ts"]);
  });
});
