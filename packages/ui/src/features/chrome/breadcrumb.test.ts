import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { contextBreadcrumb, formatContextBreadcrumb } from "./breadcrumb.ts";

describe("contextBreadcrumb", () => {
  it("is empty when nothing is open", () => {
    assert.deepEqual(contextBreadcrumb({ session: null, project: null }), []);
  });

  it("shows the project alone when no session is focused", () => {
    assert.deepEqual(
      contextBreadcrumb({
        session: null,
        project: { name: "qterm", path: "/repo" },
      }),
      [{ kind: "project", label: "qterm" }]
    );
  });

  it("leads with the project's group", () => {
    assert.deepEqual(
      contextBreadcrumb({
        session: { name: "shell", cwd: "/repo" },
        project: { name: "qterm", path: "/repo" },
        group: { name: "Work" },
      }),
      [
        { kind: "group", label: "Work" },
        { kind: "project", label: "qterm" },
        { kind: "session", label: "shell" },
      ]
    );
  });

  it("starts at the bot in its space", () => {
    assert.deepEqual(
      contextBreadcrumb({
        session: { name: "Fix it", cwd: "/repo" },
        project: { name: "qterm", path: "/repo" },
        bot: { name: "Ada" },
      }).map((s) => s.kind),
      ["bot", "project", "session"]
    );
    // Its own chat is the bot: no name twice, and no project.
    assert.deepEqual(contextBreadcrumb({ session: null, project: null, bot: { name: "Ada" } }), [
      { kind: "bot", label: "Ada" },
    ]);
  });

  it("drops the group without a project", () => {
    assert.deepEqual(
      contextBreadcrumb({ session: { name: "shell", cwd: "/" }, project: null, group: { name: "Work" } }),
      [{ kind: "session", label: "shell" }]
    );
  });

  it("shows the session alone when it has no project", () => {
    assert.deepEqual(
      contextBreadcrumb({
        session: { name: "shell", cwd: "/home/me" },
        project: null,
      }),
      [{ kind: "session", label: "shell" }]
    );
  });

  it("joins project and session on the main checkout", () => {
    const segments = contextBreadcrumb({
      session: { name: "shell", cwd: "/repo/" },
      project: { name: "qterm", path: "/repo" },
    });
    assert.deepEqual(segments, [
      { kind: "project", label: "qterm" },
      { kind: "session", label: "shell" },
    ]);
    assert.equal(formatContextBreadcrumb(segments), "qterm / shell");
  });

  it("inserts the worktree folder when the session is outside the checkout", () => {
    const segments = contextBreadcrumb({
      session: { name: "shell", cwd: "/repo/.worktree/feat/" },
      project: { name: "qterm", path: "/repo" },
    });
    assert.deepEqual(segments, [
      { kind: "project", label: "qterm" },
      { kind: "worktree", label: "feat" },
      { kind: "session", label: "shell" },
    ]);
    assert.equal(formatContextBreadcrumb(segments), "qterm / feat / shell");
  });

  it("uses the folder name for a worktree that lives outside the checkout", () => {
    assert.deepEqual(
      contextBreadcrumb({
        session: { name: "shell", cwd: "/tmp/feat-wt" },
        project: { name: "qterm", path: "/repo" },
      }),
      [
        { kind: "project", label: "qterm" },
        { kind: "worktree", label: "feat-wt" },
        { kind: "session", label: "shell" },
      ]
    );
  });

  it("drops blank names", () => {
    assert.deepEqual(
      contextBreadcrumb({
        session: { name: "  ", cwd: "/elsewhere/feat" },
        project: { name: "  ", path: "/repo" },
      }),
      [{ kind: "worktree", label: "feat" }]
    );
  });

  it("ends with the tab's title when no session is in front", () => {
    assert.equal(
      formatContextBreadcrumb(contextBreadcrumb({ project: { name: "qterm", path: "/repo" }, tabTitle: "Nightly" })),
      "qterm / Nightly"
    );
  });

  it("skips a worktree when there is no project", () => {
    assert.deepEqual(
      contextBreadcrumb({
        session: { name: "shell", cwd: "/elsewhere/feat" },
        project: null,
      }),
      [{ kind: "session", label: "shell" }]
    );
  });
});
