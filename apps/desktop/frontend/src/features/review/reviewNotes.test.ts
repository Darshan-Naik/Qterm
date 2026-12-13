import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  addReviewNote,
  clearReviewNotes,
  formatNoteLocation,
  formatReviewNotesPrompt,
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

  it("formats locations and markdown prompts with safe code fences", () => {
    assert.equal(
      formatNoteLocation({ path: "a.ts", line: 7, side: "modified" }),
      "a.ts:7",
    );
    assert.equal(
      formatNoteLocation({ path: "a.ts", line: 7, endLine: 12, side: "original" }),
      "a.ts:7-12 (before changes)",
    );

    const prompt = formatReviewNotesPrompt([
      {
        id: "1",
        path: "docs/readme.md",
        line: 5,
        endLine: 8,
        side: "modified",
        text: "Fix fenced block example",
        codeSnippet: "```ts\nconst a = 1;\n```",
      },
    ]);
    assert.ok(prompt.includes("`docs/readme.md:5-8`"));
    assert.ok(prompt.includes("````\n```ts"));
    assert.ok(prompt.includes("Fix fenced block example"));
  });
});
