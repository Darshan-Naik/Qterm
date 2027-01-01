import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EditorState, TextSelection } from "prosemirror-state";
import { caretAt, collectTokens, docOf, dropTokens, offsetAt, posAt, spaceTokens, textOf, tokenOf } from "./promptDoc.ts";
import { parseTokens, type ParseTokens } from "./tokens.ts";

const parse: ParseTokens = (text) => parseTokens(text);
const none: ParseTokens = () => [];
const state = (text: string, how = parse) => EditorState.create({ doc: docOf(text, how) });

const chips = (s: EditorState) => {
  const out: string[] = [];
  s.doc.descendants((node) => {
    if (node.type.name === "token") out.push(tokenOf(node).label);
  });
  return out;
};

const TEXT = 'fix @src/app.ts,\n\nthen @session:login:3f2a and @"my dir/a.md"\n';

describe("prompt document", () => {
  it("is the same text either way", () => {
    assert.equal(textOf(docOf(TEXT, parse)), TEXT);
    assert.equal(textOf(docOf("a\r\nb\rc", parse)), "a\nb\nc");
    assert.equal(textOf(docOf("", parse)), "");
    assert.deepEqual(chips(state(TEXT)), ["app.ts", "login", "a.md"]);
  });

  it("puts a place in the text at the same place in the document", () => {
    const { doc } = state(TEXT);
    for (let at = 0; at <= TEXT.length; at++) {
      const back = offsetAt(doc, posAt(doc, at));
      const inside = parseTokens(TEXT).find((t) => t.start < at && at < t.end);
      assert.equal(back, inside ? inside.end : at, `offset ${at}`);
    }
    assert.equal(offsetAt(doc, caretAt(doc, 999).from), TEXT.length);
  });
});

describe("collectTokens", () => {
  it("waits until a tag is finished", () => {
    assert.equal(collectTokens(state("see @src/app.ts", none), parse), null);
    assert.equal(collectTokens(state("see @src/app.ts.", none), parse), null);
    for (const text of ["see @src/app.ts ", "see @src/app.ts, "]) {
      const s = state(text, none);
      const next = s.apply(collectTokens(s, parse)!);
      assert.deepEqual(chips(next), ["app.ts"]);
      assert.equal(textOf(next.doc), text);
    }
  });

  it("takes the last one too for text put in whole", () => {
    const s = state("see @src/app.ts", none);
    assert.deepEqual(chips(s.apply(collectTokens(s, parse, true)!)), ["app.ts"]);
  });

  it("reads what is a tag already no more", () => {
    assert.equal(collectTokens(state(TEXT), parse, true), null);
  });
});

describe("dropTokens", () => {
  it("puts back as text what is a tag no more", () => {
    const s = state(TEXT);
    assert.equal(dropTokens(s, parse), null);
    const next = s.apply(dropTokens(s, none)!);
    assert.deepEqual(chips(next), []);
    assert.equal(textOf(next.doc), TEXT);
  });
});

describe("spaceTokens", () => {
  const typed = (text: string, at: number, insert: string) => {
    const s = state(text);
    const next = s.apply(s.tr.setSelection(TextSelection.near(s.doc.resolve(posAt(s.doc, at)))).insertText(insert, posAt(s.doc, at)));
    const tr = spaceTokens(next);
    return textOf((tr ? next.apply(tr) : next).doc);
  };

  it("keeps a word typed against a tag out of it", () => {
    const tag = "@session:login:3f2a";
    assert.equal(typed(`${tag} x`, tag.length, "and"), `${tag} and x`);
    assert.equal(typed(tag, 0, "and"), `and ${tag}`);
  });

  it("lets punctuation close one", () => {
    const tag = "@session:login:3f2a";
    assert.equal(typed(tag, tag.length, "."), `${tag}.`);
    assert.equal(typed(tag, 0, "("), `(${tag}`);
  });
});
