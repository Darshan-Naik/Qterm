import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { messageSaying } from "./messageSaying.ts";
import type { ChatItem } from "./types.ts";

const items = [
  { id: "1", kind: "user", text: "Why is the\n\n  login test flaky?" },
  { id: "2", kind: "tool", text: "login test flaky" },
  { id: "3", kind: "assistant", text: "It isn’t: the login test flaky label is old." },
] as ChatItem[];

describe("messageSaying", () => {
  it("finds the message whatever its line breaks and quotes", () => {
    assert.equal(messageSaying(items, "…is the login test flaky?")?.id, "1");
    assert.equal(messageSaying(items, "It isn't: the login…")?.id, "3");
  });

  it("takes the latest, and only what was said", () => {
    assert.equal(messageSaying(items, "login test flaky")?.id, "3");
    assert.equal(messageSaying(items.slice(0, 2), "login test flaky")?.id, "1");
  });

  it("finds a message by its tags as they read", () => {
    const text = "Carry on from @session:fix-login:3f2a and https://github.com/a/b/pull/7 please";
    const tagged = [{ id: "4", kind: "user", text }] as ChatItem[];
    assert.equal(messageSaying(tagged, "…from @fix-login and #7 please")?.id, "4");
  });

  it("finds nothing for nothing", () => {
    assert.equal(messageSaying(items, "…"), null);
    assert.equal(messageSaying(items, "deploy"), null);
  });
});
