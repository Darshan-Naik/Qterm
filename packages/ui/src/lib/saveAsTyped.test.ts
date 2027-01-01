import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { saveAsTyped } from "./saveAsTyped.ts";
import { createTextDocument, isDirty, type DocWrite } from "./textDocument.ts";

/** A setting: trimmed as it is saved, and its own version. */
function setting(value: string) {
  const at = { value, writes: 0 };
  const doc = createTextDocument({
    read: async () => ({ kind: "text", text: at.value, version: at.value }),
    write: async (text, expected): Promise<DocWrite> => {
      if (at.value !== expected) return { ok: false, error: "changed", reason: "changed" };
      at.writes += 1;
      at.value = text.trim();
      return { ok: true, version: at.value };
    },
  });
  return { at, doc };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("saveAsTyped", () => {
  it("saves once typing pauses, and leaves what is typed as it is", async () => {
    const { at, doc } = setting("old");
    await doc.refresh();
    const stop = saveAsTyped(doc, 15);
    for (const text of ["n", "ne", "new "]) doc.edit(text);
    assert.equal(at.writes, 0);
    await wait(40);
    await doc.refresh();
    assert.deepEqual([at.value, at.writes, doc.getSnapshot().text], ["new", 1, "new "]);
    stop();
  });

  it("saves what is left as it stops", async () => {
    const { at, doc } = setting("");
    await doc.refresh();
    const stop = saveAsTyped(doc, 10_000);
    doc.edit("Be brief.");
    stop();
    await wait(5);
    assert.equal(at.value, "Be brief.");
  });

  it("keeps typing apart from what someone else saved meanwhile", async () => {
    const { at, doc } = setting("old");
    await doc.refresh();
    const stop = saveAsTyped(doc, 5);
    doc.edit("mine");
    at.value = "theirs";
    await wait(25);
    assert.equal(at.value, "theirs");
    assert.equal(doc.getSnapshot().text, "mine");
    assert.equal(doc.getSnapshot().disk.kind, "changed");
    // Leaving doesn't settle it for the user.
    stop();
    await wait(5);
    assert.deepEqual([at.value, isDirty(doc.getSnapshot())], ["theirs", true]);
    await doc.save("mine");
    assert.equal(at.value, "mine");
  });
});
