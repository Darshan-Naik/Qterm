import assert from "node:assert/strict";
import { test } from "node:test";
import { storeExtensionId } from "./webStore.ts";

const id = "abcdefghijklmnopabcdefghijklmnop";

test("an extension's page in the Chrome Web Store names it, old address or new", () => {
  assert.equal(storeExtensionId(`https://chromewebstore.google.com/detail/some-tool/${id}?hl=en`), id);
  assert.equal(storeExtensionId(`https://chromewebstore.google.com/detail/${id}`), id);
  assert.equal(storeExtensionId(`https://chrome.google.com/webstore/detail/some-tool/${id}/reviews`), id);
});

test("no other page does", () => {
  assert.equal(storeExtensionId("https://chromewebstore.google.com/category/extensions"), "");
  assert.equal(storeExtensionId(`https://example.com/detail/some-tool/${id}`), "");
  assert.equal(storeExtensionId(`https://chromewebstore.google.com/detail/some-tool/${id}zz`), "");
  assert.equal(storeExtensionId(undefined), "");
});
