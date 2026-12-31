import assert from "node:assert/strict";
import { it } from "node:test";
import { isPreviewKey, isSaveKey, savesFile } from "./fileViewerKeys.ts";

const keys = (over: Partial<Parameters<typeof isSaveKey>[0]>) => ({
  key: "",
  code: "",
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
  ...over,
});

it("tells ⌘S and ⇧⌘V from their neighbours", () => {
  assert.equal(isSaveKey(keys({ metaKey: true, key: "s" })), true);
  assert.equal(isSaveKey(keys({ metaKey: true, shiftKey: true, key: "S" })), false);
  assert.equal(isPreviewKey(keys({ metaKey: true, shiftKey: true, code: "KeyV", key: "V" })), true);
  assert.equal(isPreviewKey(keys({ metaKey: true, code: "KeyV", key: "v" })), false);
});

it("leaves a save asked for in a prompt box to the box", () => {
  assert.equal(savesFile({ inViewer: true, isFront: false, typingElsewhere: false }), true);
  assert.equal(savesFile({ inViewer: false, isFront: true, typingElsewhere: false }), true);
  assert.equal(savesFile({ inViewer: false, isFront: true, typingElsewhere: true }), false);
  assert.equal(savesFile({ inViewer: false, isFront: false, typingElsewhere: false }), false);
});
