import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { compareSessions, groupProjectSessions, moveSessionId, sessionsUnder } from "./groupProjectSessions.ts";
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

  it("keeps a session deeper in a worktree with that worktree, and says what is one", () => {
    const tree = groupProjectSessions(
      [
        s({ id: "deep", name: "deep", cwd: "/repo/.worktree/feat/apps/web", worktree: "/repo/.worktree/feat" }),
        s({ id: "nested", name: "nested", cwd: "/repo/vendor/lib" }),
      ],
      "/repo",
      [{ path: "/repo/.worktree/feat", branch: "feat" }, { path: "/repo/.worktree/idle", branch: "idle" }]
    );
    assert.deepEqual(
      tree.worktrees.map((w) => [w.label, w.linked, w.roots.length]),
      [
        ["feat", true, 1],
        ["idle", true, 0],
        ["lib", false, 1],
      ]
    );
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

describe("session order", () => {
  it("lists pinned first, then the user's order, then oldest first", () => {
    const list = [
      { id: "old", createdAt: "2026-01-01" },
      { id: "new", createdAt: "2026-03-01" },
      { id: "placed2", createdAt: "2026-02-01", sortOrder: 2 },
      { id: "placed1", createdAt: "2026-04-01", sortOrder: 1 },
      { id: "pin", createdAt: "2026-05-01", pinned: true },
    ];
    assert.deepEqual(
      [...list].sort(compareSessions).map((s) => s.id),
      ["pin", "placed1", "placed2", "old", "new"]
    );
  });

  it("moves a dragged id before or after the target", () => {
    assert.deepEqual(moveSessionId(["a", "b", "c"], "c", "a", "before"), ["c", "a", "b"]);
    assert.deepEqual(moveSessionId(["a", "b", "c"], "a", "b", "after"), ["b", "a", "c"]);
    assert.deepEqual(moveSessionId(["a", "b"], "a", "a", "after"), ["a", "b"]);
    assert.deepEqual(moveSessionId(["a", "b"], "z", "a", "after"), ["a", "b"]);
  });
});

describe("sessionsUnder", () => {
  it("finds what a session started, and what those did, in any order", () => {
    const list = [
      { id: "c", parentSessionId: "b" },
      { id: "a" },
      { id: "b", parentSessionId: "a" },
      { id: "x", parentSessionId: "gone" },
    ];
    assert.deepEqual([...sessionsUnder(list, "a")].sort(), ["b", "c"]);
    assert.equal(sessionsUnder(list, null).size, 0);
  });
});
