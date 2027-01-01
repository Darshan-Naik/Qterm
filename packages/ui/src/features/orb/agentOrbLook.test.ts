import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { activityStateOf, isActivityState } from "./activityState.ts";
import { ANIMATE_LOOK, toolOrbLook } from "./agentOrbLook.ts";

describe("ANIMATE_LOOK", () => {
  it("maps statuses to the two orb families", () => {
    assert.deepEqual(ANIMATE_LOOK.action_required, { state: "waiting" });
    assert.deepEqual(ANIMATE_LOOK.task_complete, { state: "idle", variant: "done" });
    assert.deepEqual(ANIMATE_LOOK.running, { state: "using", variant: "tap" });
    assert.deepEqual(ANIMATE_LOOK.searching, { dotted: "searching" });
    assert.deepEqual(ANIMATE_LOOK.background, { dotted: "working" });
    assert.deepEqual(ANIMATE_LOOK.thinking, { dotted: "connecting" });
    assert.equal(ANIMATE_LOOK.idle.still, true);
  });
});

describe("toolOrbLook", () => {
  it("picks a look per tool", () => {
    assert.equal(activityStateOf(toolOrbLook("Bash")), "using");
    assert.equal(activityStateOf(toolOrbLook("Agent")), "working");
    assert.equal(activityStateOf(toolOrbLook("Task")), "working");
    for (const t of ["Read", "Grep", "Glob", "WebFetch", "WebSearch", "ToolSearch"]) {
      assert.equal(activityStateOf(toolOrbLook(t)), "searching");
    }
    assert.equal(activityStateOf(toolOrbLook("Edit")), "connecting");
    assert.equal(activityStateOf(toolOrbLook(null)), "connecting");
  });
});

describe("activityStateOf", () => {
  it("names idle and done apart", () => {
    assert.equal(activityStateOf(ANIMATE_LOOK.idle), "idle");
    assert.equal(activityStateOf(ANIMATE_LOOK.task_complete), "done");
  });
});

// A look with no state of its own would have no loader, and an extension no name to draw it by.
describe("every look the app gives an orb", () => {
  for (const [status, look] of Object.entries(ANIMATE_LOOK)) {
    it(`has a state of its own: ${status}`, () => {
      const drawn = "dotted" in look ? look.dotted : look.state;
      assert.ok(isActivityState(String(drawn)));
    });
  }
});
