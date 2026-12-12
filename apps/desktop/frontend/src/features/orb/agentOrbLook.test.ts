import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ANIMATE_LOOK, orbStateName, toolOrbLook } from "./agentOrbLook.ts";

describe("ANIMATE_LOOK", () => {
  it("maps statuses to the two orb families", () => {
    assert.deepEqual(ANIMATE_LOOK.action_required, { state: "waiting" });
    assert.deepEqual(ANIMATE_LOOK.task_complete, { state: "idle", variant: "blink" });
    assert.deepEqual(ANIMATE_LOOK.running, { state: "using", variant: "tap" });
    assert.deepEqual(ANIMATE_LOOK.searching, { dotted: "searching" });
    assert.deepEqual(ANIMATE_LOOK.background, { dotted: "working" });
    assert.deepEqual(ANIMATE_LOOK.thinking, { dotted: "connecting" });
    assert.equal(ANIMATE_LOOK.idle.still, true);
  });
});

describe("toolOrbLook", () => {
  it("picks a look per tool", () => {
    assert.equal(orbStateName(toolOrbLook("Bash")), "using");
    assert.equal(orbStateName(toolOrbLook("Agent")), "working");
    assert.equal(orbStateName(toolOrbLook("Task")), "working");
    for (const t of ["Read", "Grep", "Glob", "WebFetch", "WebSearch", "ToolSearch"]) {
      assert.equal(orbStateName(toolOrbLook(t)), "searching");
    }
    assert.equal(orbStateName(toolOrbLook("Edit")), "connecting");
    assert.equal(orbStateName(toolOrbLook(null)), "connecting");
  });
});

describe("orbStateName", () => {
  it("names idle and done apart", () => {
    assert.equal(orbStateName(ANIMATE_LOOK.idle), "idle");
    assert.equal(orbStateName(ANIMATE_LOOK.task_complete), "done");
  });
});
