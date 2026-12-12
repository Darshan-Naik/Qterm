import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { groupProjectSessions } from "./groupProjectSessions.ts";
import type { SessionInfo } from "../../store/types.ts";

function s(partial: Partial<SessionInfo> & Pick<SessionInfo, "id" | "name" | "cwd">): SessionInfo {
  return {
    projectId: "p1",
    ...partial,
  };
}

describe("groupProjectSessions", () => {
  it("keeps main sessions flat and nests sub-sessions", () => {
    const tree = groupProjectSessions(
      [
        s({ id: "a", name: "root", cwd: "/repo", createdAt: "2026-01-01T00:00:00Z" }),
        s({
          id: "b",
          name: "child",
          cwd: "/repo",
          parentSessionId: "a",
          createdAt: "2026-01-01T00:01:00Z",
        }),
        s({ id: "c", name: "other", cwd: "/repo", createdAt: "2026-01-01T00:02:00Z" }),
      ],
      "/repo"
    );
    assert.equal(tree.roots.length, 2);
    assert.equal(tree.roots[0].session.id, "a");
    assert.equal(tree.roots[0].children.length, 1);
    assert.equal(tree.roots[0].children[0].session.id, "b");
    assert.equal(tree.roots[1].session.id, "c");
    assert.equal(tree.worktrees.length, 0);
  });

  it("groups worktree sessions under their cwd", () => {
    const tree = groupProjectSessions(
      [
        s({ id: "m", name: "main", cwd: "/repo", createdAt: "2026-01-01T00:00:00Z" }),
        s({
          id: "w1",
          name: "wt",
          cwd: "/repo/.worktree/feat",
          createdAt: "2026-01-01T00:01:00Z",
        }),
        s({
          id: "w2",
          name: "wt-child",
          cwd: "/repo/.worktree/feat",
          parentSessionId: "w1",
          createdAt: "2026-01-01T00:02:00Z",
        }),
      ],
      "/repo"
    );
    assert.equal(tree.roots.length, 1);
    assert.equal(tree.worktrees.length, 1);
    assert.equal(tree.worktrees[0].label, "feat");
    assert.equal(tree.worktrees[0].roots.length, 1);
    assert.equal(tree.worktrees[0].roots[0].children[0].session.id, "w2");
  });

  it("keeps linked worktrees visible even when they have no sessions yet", () => {
    const tree = groupProjectSessions(
      [s({ id: "m", name: "main", cwd: "/repo", createdAt: "2026-01-01T00:00:00Z" })],
      "/repo",
      [{ path: "/repo/.worktree/wt-5", branch: "wt-5" }]
    );
    assert.equal(tree.roots.length, 1);
    assert.equal(tree.worktrees.length, 1);
    assert.equal(tree.worktrees[0].cwd, "/repo/.worktree/wt-5");
    assert.equal(tree.worktrees[0].label, "wt-5");
    assert.equal(tree.worktrees[0].roots.length, 0);
  });
});
