import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { changedWords, changedWordsByRow, markRanges, markWords } from "./wordDiff.ts";

describe("changedWords", () => {
  const words = (before: string, after: string) => {
    const r = changedWords(before, after);
    return r && [r.before.map(([s, e]) => before.slice(s, e)), r.after.map(([s, e]) => after.slice(s, e))];
  };

  it("finds the words that changed on an edited line", () => {
    assert.deepEqual(
      words("rows.map((row) => ({ ...row, total: Number(row.total) }));", "rows.map((row) => ({ ...row, total: money(row.total) }));"),
      [["Number"], ["money"]]
    );
    assert.deepEqual(words("return a;", "return a + b;"), [[], [" + b"]]);
    assert.deepEqual(words("größe = 1", "größen = 1"), [["größe"], ["größen"]]);
  });

  it("says nothing of lines that share little, or are very long", () => {
    assert.equal(changedWords('import foo from "bar";', "return 42 + x * y;"), null);
    assert.equal(changedWords("a".repeat(500), "b".repeat(500)), null);
    assert.equal(changedWords("same", "same"), null);
  });
});

describe("changedWordsByRow", () => {
  it("pairs each removed line with the added one in its place", () => {
    const rows = [
      { kind: "context" as const, text: "const x = () => {" },
      { kind: "del" as const, text: "  return list(10);" },
      { kind: "del" as const, text: "  // old way, kept" },
      { kind: "add" as const, text: "  return list(20);" },
      { kind: "add" as const, text: "  // new way, kept" },
    ];
    assert.deepEqual([...changedWordsByRow(rows).keys()].sort(), [1, 2, 3, 4]);
  });

  it("leaves a long rewrite alone", () => {
    const rows = [
      ...Array.from({ length: 9 }, () => ({ kind: "del" as const, text: "a b" })),
      { kind: "add" as const, text: "a c" },
    ];
    assert.equal(changedWordsByRow(rows).size, 0);
  });
});

describe("markRanges", () => {
  it("counts an escaped character as one", () => {
    const html = '<span class="mtk1">a &lt; </span><span class="mtk4">oldName</span><span class="mtk1">;</span>';
    assert.equal(
      markRanges(html, [[4, 11]], "w"),
      '<span class="mtk1">a &lt; </span><span class="mtk4"><mark class="w">oldName</mark></span><span class="mtk1">;</span>'
    );
  });

  it("closes and opens again across tags", () => {
    assert.equal(
      markRanges('<span class="a">foo</span><span class="b">bar</span>', [[1, 5]], "w"),
      '<span class="a">f<mark class="w">oo</mark></span><span class="b"><mark class="w">ba</mark>r</span>'
    );
  });
});

describe("markWords", () => {
  it("marks coloured rows as they are and plain ones escaped", () => {
    const row = (kind: "add" | "del", text: string) => ({ kind, text, oldNo: 1, newNo: 1 });
    const html = markWords(
      [row("del", "a<b"), row("add", "ab")],
      new Map([
        [0, [[1, 3]]],
        [1, [[1, 2]]],
      ] as const),
      new Map([[1, "<i>ab</i>"]])
    );
    assert.equal(html.get(0), 'a<mark class="diff-word-del">&lt;b</mark>');
    assert.equal(html.get(1), '<i>a<mark class="diff-word-add">b</mark></i>');
  });
});
