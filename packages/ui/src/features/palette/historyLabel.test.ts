import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { findProjectForCwd, historyProjectLabel } from "./historyLabel.ts";

const projects = [
  { id: "a", name: "api", path: "/work/api", color: "#60a5fa" },
  { id: "b", name: "api-docs", path: "/work/api/docs" },
];

describe("history project label", () => {
  it("picks the longest containing project", () => {
    assert.equal(findProjectForCwd("/work/api/docs/x", projects)?.id, "b");
    assert.equal(findProjectForCwd("/work/api", projects)?.id, "a");
    assert.equal(findProjectForCwd("/work/apix", projects), null);
    assert.equal(findProjectForCwd("", projects), null);
  });

  it("names worktrees with their project", () => {
    assert.deepEqual(historyProjectLabel("/work/api/.worktree/fix-login/src", projects), {
      name: "api · fix-login",
      color: "#60a5fa",
    });
    assert.deepEqual(historyProjectLabel("/work/api/src", projects), { name: "api", color: "#60a5fa" });
    assert.equal(historyProjectLabel("/elsewhere", projects), null);
  });
});
