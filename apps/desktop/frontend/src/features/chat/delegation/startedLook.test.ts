import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { startedLook } from "./startedLook.ts";

describe("startedLook", () => {
  const task = (status: "working" | "done") => ({ delegated: { by: "s", status, startedAt: 1 } });

  it("puts a question to the user first", () => {
    assert.equal(startedLook(task("working"), { blocked: true, working: false }).label, "Needs you");
  });

  it("says when a waiting one goes on", () => {
    const look = startedLook({ ...task("working"), limitResume: { at: Date.now() + 3_600_000 } }, undefined);
    assert.match(look.label, /^Resumes .*[AP]M$/);
    assert.equal(look.live, false);
  });

  it("is working for as long as its task is open", () => {
    assert.deepEqual([startedLook(task("working"), undefined).label, startedLook(task("done"), undefined).label], ["Working", "Done"]);
  });

  it("goes by the agent where there is no task", () => {
    assert.equal(startedLook({}, { blocked: false, working: true }).label, "Working");
    assert.equal(startedLook({}, undefined).label, "Idle");
  });
});
