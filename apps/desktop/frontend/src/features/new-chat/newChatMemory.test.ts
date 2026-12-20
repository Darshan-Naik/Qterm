import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  NEW_CHAT_QUESTIONS,
  choiceKey,
  firstName,
  pickQuestion,
  sanitizeNewChatMemory,
  titleFromText,
} from "./newChatMemory.ts";

describe("new chat memory", () => {
  it("drops malformed fields", () => {
    const m = sanitizeNewChatMemory({
      kind: "rocket",
      projectId: 7,
      agents: { session: "codex", nope: "x", orchestrator: "" },
      choices: { [choiceKey("session", "codex")]: { model: "m", effort: 2 }, bad: null },
    });
    assert.equal(m.kind, "session");
    assert.equal(m.projectId, "");
    assert.deepEqual(m.agents, { session: "codex" });
    assert.deepEqual(m.choices, { "session:codex": { model: "m" } });
    assert.equal(sanitizeNewChatMemory("junk").kind, "session");
  });

  it("keeps a known kind", () => {
    assert.equal(sanitizeNewChatMemory({ kind: "automation" }).kind, "automation");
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
