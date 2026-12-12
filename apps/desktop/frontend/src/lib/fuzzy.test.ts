import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { fuzzyFilter, fuzzyMatches, fuzzyRank } from "./fuzzy.ts";

describe("fuzzy", () => {
  it("matches substrings and abbreviations", () => {
    assert.ok(fuzzyMatches("panel", "src/features/git/GitPanel.tsx"));
    assert.ok(fuzzyMatches("gitpan", "src/features/git/GitPanel.tsx"));
    assert.ok(fuzzyMatches("GFL", "features/git/GitFileList.tsx"));
  });

  it("needs every word, in any order", () => {
    assert.ok(fuzzyMatches("list git", "features/git/GitFileList.tsx"));
    assert.ok(!fuzzyMatches("list review", "features/git/GitFileList.tsx"));
  });

  it("rejects scattered letters", () => {
    assert.ok(!fuzzyMatches("xyz", "src/main.ts"));
    assert.ok(!fuzzyMatches("aeiou", "a long unrelated filename without vowels in order oops"));
  });

  it("empty query matches everything", () => {
    assert.deepEqual(fuzzyFilter("", ["b", "a"], (s) => s), ["b", "a"]);
  });

  it("filter keeps order, rank puts the closer match first", () => {
    const files = ["src/app/ReviewPanel.tsx", "src/review.ts", "docs/notes.md"];
    assert.deepEqual(fuzzyFilter("review", files, (s) => s), files.slice(0, 2));
    assert.equal(fuzzyRank("review", files, (s) => s)[0], "src/review.ts");
  });
});
