import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  NEW_CHAT_QUESTIONS,
  firstName,
  pickQuestion,
  startingChoices,
  storedSessionAgent,
  titleFromText,
} from "./newChatMemory.ts";

describe("what the New tab starts on", () => {
  it("reads the agent last picked for a session, whatever else is stored", () => {
    assert.equal(storedSessionAgent({ kind: "bot", agents: { session: "codex", bot: "x" } }), "codex");
    assert.equal(storedSessionAgent({ agents: { session: 7 } }), "");
    assert.equal(storedSessionAgent("junk"), "");
    assert.equal(storedSessionAgent(null), "");
  });

  it("starts from the agent's own choices, and an automation on Full access", () => {
    const defaults = { model: "big", permissionMode: "plan" };
    assert.deepEqual(startingChoices("session", defaults), defaults);
    assert.deepEqual(startingChoices("automation", defaults), { model: "big", permissionMode: "full-access" });
  });
});

describe("new chat greeting", () => {
  it("takes the first name", () => {
    assert.equal(firstName("  Ada  Lovelace "), "Ada");
    assert.equal(firstName(""), "");
    assert.equal(firstName(null), "");
  });

  it("picks a question from the list", () => {
    assert.equal(pickQuestion(() => 0), NEW_CHAT_QUESTIONS[0]);
    assert.equal(pickQuestion(() => 0.9999), NEW_CHAT_QUESTIONS[NEW_CHAT_QUESTIONS.length - 1]);
  });

  it("titles from the first line", () => {
    assert.equal(titleFromText("Fix the login bug\nand more"), "Fix the login bug");
    const long = titleFromText("word ".repeat(30), 20);
    assert.ok(long.length <= 20 && long.endsWith("…"));
  });
});
