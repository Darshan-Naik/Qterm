import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ProjectInfo, SessionInfo } from "../../store/types.ts";
import { landingSession, projectBuckets, projectSections, projectsInOrder, sessionsInOrder, stepThrough } from "./projectBuckets.ts";

const project = (id: string, groupId?: string): ProjectInfo => ({ id, name: id, path: `/${id}`, groupId });
const session = (id: string, over: Partial<SessionInfo> = {}): SessionInfo => ({
  id,
  name: id,
  projectId: "p",
  cwd: "/p",
  createdAt: `2026-01-0${id.length}T00:00:00Z`,
  ...over,
});
const ids = (list: { id: string }[]) => list.map((x) => x.id);

describe("projectBuckets", () => {
  const groups = [
    { id: "g1", name: "Work" },
    { id: "g2", name: "Empty" },
  ];
  it("lists groups first, empty ones too, then the rest", () => {
    const buckets = projectBuckets([project("a"), project("b", "g1"), project("c", "gone")], groups);
    assert.deepEqual(
      buckets.map((b) => [b.label, ids(b.projects)]),
      [
        ["Work", ["b"]],
        ["Empty", []],
        [null, ["c"]],
        [null, ["a"]],
      ]
    );
  });

  it("lists this Mac first, then each machine with its Home on top", () => {
    const all = [
      { ...project("far", "machine:box"), machine: "box" },
      { ...project("home@box", "machine:box"), machine: "box" },
      project("a"),
      project("b", "g1"),
    ];
    const withBox = [{ id: "machine:box", name: "Box", machine: "box" }, ...groups];
    const sections = projectSections(projectBuckets(all, withBox));
    assert.deepEqual(
      sections.map((s) => [s.name, ids(s.buckets.flatMap((b) => b.projects))]),
      [
        ["This Mac", ["b", "a"]],
        ["Box", ["home@box", "far"]],
      ]
    );
    assert.deepEqual(projectSections(projectBuckets([project("a")], [])).map((s) => s.name), ["This Mac"]);
  });

  it("counts projects as they are listed", () => {
    assert.deepEqual(ids(projectsInOrder([project("a"), project("b", "g1")], groups)), ["b", "a"]);
    assert.deepEqual(ids(projectsInOrder([project("a"), project("b")], [])), ["a", "b"]);
  });
});

describe("sessionsInOrder", () => {
  it("follows schedules, pins, places, nesting and worktrees", () => {
    const list = [
      session("wt", { cwd: "/p-feature" }),
      session("second", { sortOrder: 2 }),
      session("first", { sortOrder: 1 }),
      session("child", { parentSessionId: "first" }),
      session("pinned", { pinned: true }),
      session("ran", { createdBy: "schedule" }),
    ];
    assert.deepEqual(ids(sessionsInOrder(list, "/p")), ["ran", "pinned", "first", "child", "second", "wt"]);
  });
});

describe("landingSession", () => {
  const list = [session("a"), session("bb"), session("ccc")];
  it("prefers one already open, then the last active", () => {
    assert.equal(landingSession(list, new Set(["a", "bb"]), { a: 9e15 })?.id, "a");
    assert.equal(landingSession(list, new Set(), {})?.id, "ccc");
    assert.equal(landingSession([], new Set(), {}), null);
  });
});

describe("stepThrough", () => {
  it("goes around the ends, and starts at one from elsewhere", () => {
    const list = ["a", "b", "c"];
    assert.equal(stepThrough(list, "c", 1), "a");
    assert.equal(stepThrough(list, "a", -1), "c");
    assert.equal(stepThrough(list, "gone", 1), "a");
    assert.equal(stepThrough(list, null, -1), "c");
    assert.equal(stepThrough([], "a", 1), null);
  });
});
