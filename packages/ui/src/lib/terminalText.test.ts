import assert from "node:assert/strict";
import { test } from "node:test";
import { deviceCode, plainText, signInLink, wantsCode } from "./terminalText.ts";

test("what only a terminal draws is left out", () => {
  assert.equal(plainText("\x1b]0;title\x07\x1b[32mhello\x1b[0m\r\n"), "hello\n");
});

test("a sign-in with a page to open and a code to paste", () => {
  const said =
    "Opening browser to sign in…\nIf the browser didn't open, visit: https://claude.com/cai/oauth/authorize?code=true&state=a_b\nPaste code here if prompted > ";
  assert.equal(signInLink(said), "https://claude.com/cai/oauth/authorize?code=true&state=a_b");
  assert.equal(wantsCode(said), true);
  assert.equal(deviceCode(said), "");
  // Half printed yet, it isn't a link to open.
  assert.equal(signInLink("visit: https://claude.com/cai/oa"), "");
});

test("a sign-in with a code to type on the page", () => {
  const said = "1. Open this link\n   https://auth.openai.com/codex/device\n\n2. Enter this one-time code\n   ABCD-12345\n";
  assert.equal(signInLink(said), "https://auth.openai.com/codex/device");
  assert.equal(deviceCode(said), "ABCD-12345");
});
