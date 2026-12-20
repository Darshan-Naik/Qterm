import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { notchSize, orderActions, summarizeActivity, urgencyColor } from "./notchTokens.ts";

const row = (sessionId: string, color?: string) => ({ sessionId, name: sessionId, color });

describe("summarizeActivity", () => {
  it("counts each bucket, and only waiting sessions in notifications mode", () => {
    const act = { input: [row("a")], running: [row("b"), row("c")], done: [] };
    assert.equal(summarizeActivity(act, false), "1 needs you · 2 running");
    assert.equal(summarizeActivity(act, true), "1 needs you");
    assert.equal(summarizeActivity({ input: [], running: [], done: [] }, false), "All quiet");
  });
});

describe("orderActions", () => {
  it("puts the primary action last", () => {
    const out = orderActions([
      { id: "a", label: "Allow", tone: "primary" },
      { id: "d", label: "Deny", tone: "danger" },
      { id: "o", label: "Open", tone: "neutral" },
    ]);
    assert.deepEqual(
      out.map((a) => a.label),
      ["Open", "Deny", "Allow"],
    );
  });
});

describe("urgencyColor", () => {
  it("prefers the waiting session, then done, then running", () => {
    assert.equal(urgencyColor({ input: [row("a", "#f00")], done: [row("b", "#0f0")], running: [] }, false), "#f00");
    assert.equal(urgencyColor({ input: [], done: [row("b", "#0f0")], running: [] }, false), "#0f0");
    assert.equal(urgencyColor({ input: [], done: [row("b", "#0f0")], running: [] }, true), undefined);
  });
});

describe("notchSize", () => {
  it("floors a missing or tiny reading", () => {
    assert.deepEqual(notchSize(undefined), { width: 186, height: 34 });
    assert.deepEqual(notchSize({ notchWidth: 100, notchHeight: 20 }), { width: 150, height: 30 });
    assert.deepEqual(notchSize({ notchWidth: 192, notchHeight: 32 }), { width: 192, height: 32 });
  });
});
