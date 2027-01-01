import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  noteLocation,
  noteTag,
  packReviewNotes,
  parseReviewNotes,
  unpackReviewNotes,
  withReviewNotes,
  type SentNote,
} from "./noteText.ts";
import type { ReviewNote } from "./reviewNotes.ts";

const rename: ReviewNote = {
  id: "rn-1-1",
  path: "src/foo.ts",
  line: 31,
  endLine: 33,
  side: "modified",
  text: "Rename this\n\nand its tests",
  codeSnippet: "function a() {\n\n}",
  context: "commit 1a2b3c4",
};
const dropped: ReviewNote = { id: "rn-1-2", path: "src/bar.ts", line: 8, side: "original", text: "Why drop this: it held?" };

const bare = ({ id: _id, ...note }: ReviewNote): SentNote => note;
/** Without the fields left undefined. */
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

describe("comments in a message", () => {
  it("says where each is", () => {
    assert.equal(noteLocation(rename), "src/foo.ts:31-33");
    assert.equal(noteLocation(dropped), "src/bar.ts:8");
  });

  it("reads back what it sends", () => {
    const text = withReviewNotes("Before we merge", [bare(rename), bare(dropped)]);
    assert.ok(text.includes("1. src/foo.ts:31-33, in commit 1a2b3c4: Rename this"));
    assert.ok(text.includes("\n   | function a() {"));
    assert.ok(text.includes("2. src/bar.ts:8 (before changes): Why drop this: it held?"));
    const back = parseReviewNotes(text);
    assert.equal(back.message, "Before we merge");
    assert.deepEqual(plain(back.notes), plain([bare(rename), bare(dropped)]));
    assert.equal(withReviewNotes(back.message, back.notes), text);
  });

  it("leaves text that only looks like it has some", () => {
    for (const text of ["hello", "[Review comments · 1]\n1. a.ts:3: cut short", "[Review comments · 1]\nnot one\n(Address each comment."]) {
      assert.deepEqual(parseReviewNotes(text), { message: text, notes: [] });
    }
  });

  it("numbers the tags of a draft, and gives them back", () => {
    const draft = `Fix ${noteTag("rn-1-2")} then ${noteTag("rn-1-1")} and ${noteTag("rn-1-2")} ${noteTag("gone")}`;
    const sent = packReviewNotes(draft, [rename, dropped]);
    assert.ok(sent.startsWith("Fix [comment 1] then [comment 2] and [comment 1]\n"));
    let n = 0;
    const back = unpackReviewNotes(sent, () => `new-${++n}`);
    assert.equal(back, "Fix @comment:new-1 then @comment:new-2 and @comment:new-1");
  });

  it("tags those the message never referred to at its end", () => {
    const sent = withReviewNotes("Have a look", [bare(dropped)]);
    assert.equal(unpackReviewNotes(sent, () => "x"), "Have a look @comment:x");
    assert.equal(packReviewNotes("no comments", [rename]), "no comments");
  });
});
