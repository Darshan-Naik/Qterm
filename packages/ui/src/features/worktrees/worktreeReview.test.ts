import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { byProject, countWorktrees, matching, mergedAndFree, worktreeLabel, worktreeLine, type ReviewedWorktree } from "./worktreeReview.ts";

const wt = (path: string, more: Partial<ReviewedWorktree> = {}): ReviewedWorktree => ({
  projectId: "p",
  projectName: "api",
  root: "/api",
  path,
  branch: path.slice(path.lastIndexOf("/") + 1),
  lastActive: 0,
  sessions: 0,
  state: "active",
  matches: [],
  keeps: [],
  ...more,
});

describe("the worktree review", () => {
  it("lists each project's, the longest unused first", () => {
    const groups = byProject([
      wt("/api/new", { lastActive: 9 }),
      wt("/web/a", { projectId: "w", projectName: "web", root: "/web" }),
      wt("/api/old", { lastActive: 1 }),
    ]);
    assert.deepEqual(groups.map((g) => [g.name, g.worktrees.map((w) => w.branch)]), [["api", ["old", "new"]], ["web", ["a"]]]);
  });

  it("counts for a rule only what is on this computer", () => {
    const rows = [
      wt("/api/a", { matches: ["merged", "inactive"] }),
      wt("/@box/api/b", { matches: ["merged"] }),
      wt("/api/c", { matches: null }),
    ];
    const machineOf = (path: string) => (path.startsWith("/@") ? "box" : "");
    assert.deepEqual(matching(rows, "merged", machineOf), ["/api/a"]);
    assert.deepEqual(matching(rows, "unchanged", machineOf), []);
  });

  it("leaves a merged one that holds something for the user to pick", () => {
    const rows = [
      wt("/api/a", { state: "merged" }),
      wt("/api/b", { state: "merged", keeps: ["Has its own .env"] }),
      wt("/api/c", { state: "unchanged", keeps: null }),
    ];
    assert.deepEqual(mergedAndFree(rows), ["/api/a"]);
  });

  it("names one by its branch, else its folder, with what it holds under it", () => {
    assert.equal(worktreeLabel(wt("/api/.worktree/fix", { branch: "" })), "fix");
    assert.equal(worktreeLine(wt("/api/fix", { keeps: ["Uncommitted changes", "Locked"] })), "api: fix\nUncommitted changes, Locked");
    assert.equal(worktreeLine(wt("/api/fix")), "api: fix");
    assert.equal(countWorktrees(1), "1 worktree");
    assert.equal(countWorktrees(3), "3 worktrees");
  });
});
