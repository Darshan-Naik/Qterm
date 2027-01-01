import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readDraft, writeDraft } from "./composerDrafts.ts";

describe("composer drafts", () => {
  it("keeps text and attachments per session", () => {
    const image = { id: "1", name: "a.png", mediaType: "image/png", data: "eA==" };
    writeDraft("s1", { text: "half a thought", attachments: [image], notes: [] });
    writeDraft("s2", { text: "other", attachments: [], notes: [] });
    assert.equal(readDraft("s1").text, "half a thought");
    assert.equal(readDraft("s1").attachments.length, 1);
    assert.equal(readDraft("s2").text, "other");
  });

  it("forgets a draft once it is empty", () => {
    writeDraft("s3", { text: "x", attachments: [], notes: [] });
    writeDraft("s3", { text: "", attachments: [], notes: [] });
    assert.deepEqual(readDraft("s3"), { text: "", attachments: [], notes: [] });
    assert.deepEqual(readDraft(undefined), { text: "", attachments: [], notes: [] });
  });
});
