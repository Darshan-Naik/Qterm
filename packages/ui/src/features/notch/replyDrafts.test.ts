import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cardKey, draftFor, dropDraft, keepDraft, letDraftGo } from "./replyDrafts.ts";
import type { NotchAlert } from "./types.ts";

const alert = (id: string, sessionId?: string, draft?: string): NotchAlert => ({
  id,
  sessionId,
  kind: "done",
  title: "",
  actions: [],
  reply: { projectId: "", adapterId: "x", draft },
  createdAt: 0,
  durationMs: 0,
});

describe("reply drafts", () => {
  it("carries text to the session's next alert only", () => {
    keepDraft(alert("a1", "s1"), { text: "go on", held: true });
    assert.deepEqual(draftFor(alert("a2", "s1")), { text: "go on", held: true });
    assert.equal(draftFor(alert("a3", "s2")).text, "");
    letDraftGo(alert("a2", "s1"));
    assert.deepEqual(draftFor(alert("a4", "s1")), { text: "go on", held: false });
    dropDraft(alert("a4", "s1"));
    assert.equal(draftFor(alert("a5", "s1")).text, "");
  });
  it("forgets a box that was emptied", () => {
    keepDraft(alert("a1", "s1"), { text: "x", held: true });
    keepDraft(alert("a1", "s1"), { text: "", held: true });
    assert.equal(draftFor(alert("a1", "s1")).held, false);
  });
  it("opens a reply that came back with its own text, on its own card", () => {
    keepDraft(alert("a1", "s1"), { text: "newer", held: false });
    const back = alert("a9", "s1", "older");
    assert.deepEqual(draftFor(back), { text: "older", held: true });
    assert.equal(cardKey(back), "a9");
    assert.equal(cardKey(alert("a1", "s1")), "s1");
    dropDraft(back);
  });
  it("keeps the text of a reply that came back when it is closed for later", () => {
    letDraftGo(alert("a1", "s3", "unsent"));
    assert.deepEqual(draftFor(alert("a2", "s3")), { text: "unsent", held: false });
    dropDraft(alert("a2", "s3"));
  });
});
