import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { diffSignature } from "./diffSignature.ts";
import type { DiffFile } from "../diff/parseDiff.ts";

const file = (text: string): DiffFile => ({
  path: "a.ts",
  status: "modified",
  binary: false,
  additions: 1,
  deletions: 0,
  lines: [{ kind: "add", oldNo: null, newNo: 1, text }],
});

describe("diffSignature", () => {
  it("is stable for the same diff and changes with it", () => {
    assert.equal(diffSignature(file("x")), diffSignature(file("x")));
    assert.notEqual(diffSignature(file("x")), diffSignature(file("y")));
  });
});
