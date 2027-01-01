import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { diffTargetFor } from "./diffTarget.ts";
import type { GitFile } from "./types.ts";

const file = (over: Partial<GitFile> & { path: string }): GitFile => ({ code: " M", staged: false, unstaged: false, ...over });

describe("diffTargetFor", () => {
  const target = (files: GitFile[], path: string) => {
    const t = diffTargetFor(files, path);
    return t && [t.path, t.staged];
  };

  it("opens the working tree's diff while the change is there", () => {
    assert.deepEqual(target([file({ path: "a.ts", unstaged: true })], "a.ts"), ["a.ts", false]);
    assert.deepEqual(target([file({ path: "a.ts", staged: true, unstaged: true })], "a.ts"), ["a.ts", false]);
    assert.deepEqual(target([file({ path: "a.ts", code: "UU", conflicted: true })], "a.ts"), ["a.ts", false]);
  });

  it("opens the staged one once it is staged", () => {
    assert.deepEqual(target([file({ path: "a.ts", staged: true })], "a.ts"), ["a.ts", true]);
  });

  it("has nothing for a file without a change", () => {
    assert.equal(target([file({ path: "b.ts", unstaged: true })], "a.ts"), null);
    assert.equal(target([file({ path: "src/xa.ts", unstaged: true })], "a.ts"), null);
  });

  it("finds a file of a folder inside its repository", () => {
    assert.deepEqual(target([file({ path: "apps/web/src/a.ts", unstaged: true })], "src/a.ts"), ["apps/web/src/a.ts", false]);
  });
});
