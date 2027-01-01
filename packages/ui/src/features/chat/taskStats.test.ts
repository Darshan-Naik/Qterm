import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { taskStats } from "./taskStats.ts";

describe("task stats", () => {
  it("says what is known, in order", () => {
    assert.deepEqual(
      taskStats({
        agentType: "Explore",
        model: "claude-x-20250101",
        usage: { tokens: 12400, toolUses: 1, durationMs: 92_000 },
        withDuration: true,
      }),
      ["Explore", "claude-x", "12.4k tokens", "1 tool call", "1m 32s"]
    );
    assert.deepEqual(taskStats({}), []);
    assert.deepEqual(taskStats({ usage: { tokens: 5, toolUses: 2, durationMs: 0 }, withDuration: true }), [
      "5 tokens",
      "2 tool calls",
    ]);
  });
});
