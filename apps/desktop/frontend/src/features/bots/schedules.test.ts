import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Automation } from "../automations/types.ts";
import { botOfAutomation, botSchedulesOf } from "./schedules.ts";

const auto = (id: string, extra: Partial<Automation> = {}): Automation => ({
  id,
  projectId: "home",
  name: id,
  prompt: "",
  schedule: { kind: "interval", everyMinutes: 5 },
  sessionMode: "same",
  notify: "never",
  enabled: true,
  nextRunAt: 10,
  expiresAt: null,
  createdAt: 0,
  runs: [],
  ...extra,
});

const bots = [{ id: "b1", sessionId: "s1" }, { id: "b2", sessionId: "s2" }];

describe("bot schedules", () => {
  it("belong to the bot whose chat they run in", () => {
    assert.equal(botOfAutomation(bots, auto("a", { sessionId: "s2" }))?.id, "b2");
    assert.equal(botOfAutomation(bots, auto("a", { sessionId: "s2", sessionMode: "fresh" })), undefined);
    assert.equal(botOfAutomation(bots, auto("a")), undefined);
    assert.equal(botOfAutomation([{ sessionId: "" }], auto("a", { sessionId: "" })), undefined);
  });

  it("lists a bot's soonest first, paused last, archived never", () => {
    const list = [
      auto("late", { sessionId: "s1", nextRunAt: 9 }),
      auto("paused", { sessionId: "s1", nextRunAt: 1, enabled: false }),
      auto("soon", { sessionId: "s1", nextRunAt: 3 }),
      auto("gone", { sessionId: "s1", archivedAt: 1 }),
      auto("other", { sessionId: "s2" }),
    ];
    assert.deepEqual(botSchedulesOf(list, "s1").map((a) => a.id), ["soon", "late", "paused"]);
  });
});
