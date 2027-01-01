import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DiffFile, DiffLine } from "../diff/parseDiff.ts";
import { HEADER, MAX_DIFF_MATCHES, searchDiff } from "./diffFind.ts";

const line = (kind: DiffLine["kind"], text: string): DiffLine => ({ kind, text, oldNo: 1, newNo: 1 });
const file = (path: string, lines: DiffLine[]): DiffFile => ({
  path,
  status: "modified",
  binary: false,
  additions: 1,
  deletions: 0,
  lines,
});

describe("searchDiff", () => {
  it("finds every match in the order they are read, whatever the case", () => {
    const files = [file("a.ts", [line("add", "Foo foo"), line("context", "bar")]), file("foo.ts", [line("del", "xfoo")])];
    assert.deepEqual(searchDiff(files, "foo", {}), [
      { path: "a.ts", row: 0, nth: 0 },
      { path: "a.ts", row: 0, nth: 1 },
      { path: "foo.ts", row: HEADER, nth: 0 },
      { path: "foo.ts", row: 0, nth: 0 },
    ]);
    assert.deepEqual(searchDiff(files, "", {}), []);
  });

  it("counts through a header, and passes over hunk marks", () => {
    assert.deepEqual(searchDiff([file("api/api.ts", [line("hunk", "@@ api @@")])], "api", {}), [
      { path: "api/api.ts", row: HEADER, nth: 0 },
      { path: "api/api.ts", row: HEADER, nth: 1 },
    ]);
  });

  it("looks in a run of unmodified lines only once it is unfolded", () => {
    const lines = [line("add", "new"), ...Array.from({ length: 20 }, (_, i) => line("context", i === 15 ? "needle" : "x"))];
    const files = [file("a.ts", lines)];
    assert.deepEqual(searchDiff(files, "needle", {}), []);
    assert.deepEqual(searchDiff(files, "needle", { "a.ts": new Set([4]) }), [{ path: "a.ts", row: 16, nth: 0 }]);
  });

  it("stops at the most that is worth stepping through", () => {
    const lines = Array.from({ length: MAX_DIFF_MATCHES + 50 }, () => line("add", "a"));
    assert.equal(searchDiff([file("z", lines)], "a", {}).length, MAX_DIFF_MATCHES);
  });
});
