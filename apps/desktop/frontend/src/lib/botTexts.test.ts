import assert from "node:assert/strict";
import { it } from "node:test";
import { botMemoryKey, botSoulKey, dropBotDrafts, hasBotDraft } from "./botTexts.ts";
import { keepDocument, reclaimDocument } from "./keptDocuments.ts";
import { createTextDocument, type DocIo } from "./textDocument.ts";
import { trackDocument } from "./trackDocument.ts";
import { isUnsaved } from "./unsavedWork.ts";

const io = (text: string): DocIo => ({
  read: async () => ({ kind: "text", text, version: text }),
  write: async (next) => ({ ok: true, version: next }),
});

/** Typed in a section that then went off screen. */
async function leaveTyped(key: string, text: string) {
  const doc = createTextDocument(io("before"));
  await doc.refresh();
  const stop = trackDocument(doc, { key, path: "memory" });
  doc.edit(text);
  keepDocument(key, doc, stop);
  return doc;
}

it("keeps a draft for the bot it was typed for, and no other", async () => {
  await leaveTyped(botMemoryKey("a"), "typed");
  assert.equal(hasBotDraft(botMemoryKey("a")), true);
  assert.equal(hasBotDraft(botSoulKey("a")), false);
  assert.equal(hasBotDraft(botMemoryKey("b")), false);
  reclaimDocument(botMemoryKey("a"));
});

it("is no draft any more once it was saved out of sight", async () => {
  const doc = await leaveTyped(botSoulKey("a"), "typed");
  await doc.save("save");
  assert.equal(hasBotDraft(botSoulKey("a")), false);
  assert.equal(isUnsaved(botSoulKey("a")), false);
  reclaimDocument(botSoulKey("a"));
});

it("lets a deleted bot's drafts go, and only those", async () => {
  await leaveTyped(botMemoryKey("a"), "typed");
  await leaveTyped(botMemoryKey("b"), "typed");
  await dropBotDrafts("a");
  assert.equal(isUnsaved(botMemoryKey("a")), false);
  assert.equal(isUnsaved(botMemoryKey("b")), true);
  assert.equal(hasBotDraft(botMemoryKey("b")), true);
});
