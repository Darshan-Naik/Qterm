import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createPathIndex, fuzzyFilter, fuzzyMatches, fuzzyRank, fuzzySearch, TEXT_KEYS } from "./fuzzy.ts";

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

  it("supports multi-key weighted search and boost", () => {
    const items = [
      { id: "a", name: "Settings", keywords: "preferences", active: false },
      { id: "b", name: "Shortcuts", keywords: "hotkeys keybindings", active: false },
      { id: "c", name: "Alpha", keywords: "", active: true },
      { id: "d", name: "Alpha", keywords: "", active: false },
    ];
    const keys = [
      { text: (x: (typeof items)[number]) => x.name },
      { text: (x: (typeof items)[number]) => x.keywords, weight: 0.7 },
    ];
    const byKeyword = fuzzyRank("hotkeys", items, { keys });
    assert.equal(byKeyword[0]?.id, "b");

    const boosted = fuzzySearch("alpha", items, {
      keys,
      boost: (x) => (x.active ? 0.02 : 0),
    });
    assert.equal(boosted[0]?.item.id, "c");
  });

  it("indexes paths with basename preference and split highlight indexes", () => {
    const paths = ["src/components/button/index.ts", "src/components/Button.tsx", "src/lib/utils.ts"];
    const search = createPathIndex(paths, (p) => p);
    const hits = search("button", 10);
    assert.equal(hits[0]?.item, "src/components/Button.tsx");
    assert.deepEqual(hits[0]?.baseIndexes, [0, 1, 2, 3, 4, 5]);

    const dirHit = search("lib/ut", 10)[0];
    assert.equal(dirHit?.item, "src/lib/utils.ts");
    assert.ok((dirHit?.dirIndexes?.length ?? 0) > 0);
    assert.ok((dirHit?.baseIndexes?.length ?? 0) > 0);
  });

  it("ranks plain string lists with TEXT_KEYS", () => {
    const branches = ["feat/search-ui", "main", "fix/fuzzy-search"];
    const hits = fuzzyRank("fuzzy", branches, { keys: TEXT_KEYS });
    assert.equal(hits[0], "fix/fuzzy-search");
  });
});
