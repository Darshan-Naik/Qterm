import assert from "node:assert/strict";
import { test } from "node:test";
import { answerKey, escapesToBox, keysArmed, mayAllowByKey, type AnswerKeyState, type KeyPress } from "./approvalKeys.ts";

const ready: AnswerKeyState = {
  windowFocused: true,
  inBox: true,
  boxEmpty: true,
  waiting: 1,
  answerable: true,
  overlayOpen: false,
};
const press = (key: string, more: Partial<KeyPress> = {}): KeyPress => ({
  key,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  repeat: false,
  isComposing: false,
  ...more,
});

test("the keys act only from an empty box with one request over it", () => {
  assert.equal(keysArmed(ready), true);
  const not: Partial<AnswerKeyState>[] = [
    { windowFocused: false },
    { inBox: false },
    { boxEmpty: false },
    { waiting: 2 },
    { waiting: 0 },
    { answerable: false },
    { overlayOpen: true },
  ];
  for (const change of not) assert.equal(answerKey({ ...ready, ...change }, press("Enter", { metaKey: true })), null);
});

test("⌘↵ goes to Allow, ⌘⌫ denies, and anything else keeps its meaning", () => {
  assert.equal(answerKey(ready, press("Enter", { metaKey: true })), "focus-allow");
  assert.equal(answerKey(ready, press("Backspace", { metaKey: true })), "deny");
  for (const other of [
    press("Enter"),
    press("Enter", { metaKey: true, shiftKey: true }),
    press("Enter", { metaKey: true, repeat: true }),
    press("Backspace", { metaKey: true, isComposing: true }),
    press("Enter", { ctrlKey: true }),
    press("a", { metaKey: true }),
  ])
    assert.equal(answerKey(ready, other), null);
});

test("Return allows only once the request has been there to read, on a fresh press", () => {
  const seen = { windowFocused: true, overlayOpen: false, ageMs: 500 };
  assert.equal(mayAllowByKey(seen, press("Enter")), true);
  assert.equal(mayAllowByKey(seen, press(" ")), true);
  assert.equal(mayAllowByKey({ ...seen, ageMs: 100 }, press("Enter")), false);
  assert.equal(mayAllowByKey(seen, press("Enter", { repeat: true })), false);
  assert.equal(mayAllowByKey(seen, press("Enter", { metaKey: true })), false);
  assert.equal(mayAllowByKey({ ...seen, overlayOpen: true }, press("Enter")), false);
});

test("Escape leaves the card unless something is open over it", () => {
  assert.equal(escapesToBox(false, press("Escape")), true);
  assert.equal(escapesToBox(true, press("Escape")), false);
});
