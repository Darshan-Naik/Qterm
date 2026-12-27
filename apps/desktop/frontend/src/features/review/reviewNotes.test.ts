import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  addReviewNote,
  clearReviewNotes,
  getReviewNotes,
  removeReviewNote,
} from "./reviewNotes.ts";

describe("reviewNotes", () => {
  it("adds, lists, removes, and clears notes per scope", () => {
    const scope = "repo:/tmp/test-review-notes";
    clearReviewNotes(scope);
    assert.equal(getReviewNotes(scope).length, 0);

    const blank = addReviewNote(scope, {
      path: "src/app.ts",
      line: 10,
      side: "modified",
      text: "   ",
    });
    assert.equal(blank, null);

    const n1 = addReviewNote(scope, {
      path: "src/app.ts",
      line: 10,
      endLine: 14,
      side: "modified",
      text: "Handle empty input",
      codeSnippet: "const x = input.trim();",
    });
    const n2 = addReviewNote(scope, {
      path: "src/util.ts",
      line: 3,
      side: "original",
      text: "Why was this guard removed?",
    });
    assert.ok(n1 && n2);
    assert.equal(getReviewNotes(scope).length, 2);

    removeReviewNote(scope, n1.id);
    assert.equal(getReviewNotes(scope).length, 1);
    assert.equal(getReviewNotes(scope)[0].id, n2.id);

    clearReviewNotes(scope);
    assert.equal(getReviewNotes(scope).length, 0);
  });
});
