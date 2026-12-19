import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  automationTabId,
  isWorkspaceTab,
  liveWorkspaceTabIds,
  parseWorkspaceTab,
  staleWorkspaceTabs,
  teamTabId,
} from "./workspaceTabs.ts";

describe("workspace tab ids", () => {
  it("round-trips team and automation ids", () => {
    assert.deepEqual(parseWorkspaceTab(teamTabId("t1")), { kind: "team", id: "t1" });
    assert.deepEqual(parseWorkspaceTab(automationTabId("a1")), { kind: "automation", id: "a1" });
  });

  it("keeps ids that contain the separator", () => {
    assert.deepEqual(parseWorkspaceTab(teamTabId("a:b")), { kind: "team", id: "a:b" });
  });

  it("is null for sessions, the New tab and empty ids", () => {
    assert.equal(parseWorkspaceTab("3f2c-session"), null);
    assert.equal(parseWorkspaceTab("qterm-new-chat"), null);
    assert.equal(parseWorkspaceTab("qterm-team:"), null);
    assert.equal(parseWorkspaceTab(""), null);
    assert.equal(parseWorkspaceTab(null), null);
    assert.equal(isWorkspaceTab("qterm-automation:  "), false);
    assert.equal(isWorkspaceTab(teamTabId("t1")), true);
  });
});

describe("liveWorkspaceTabIds", () => {
  it("keeps listed teams and automations that are not archived", () => {
    const ids = liveWorkspaceTabIds(
      [
        { id: "t1", status: "active" },
        { id: "t2", status: "done" },
        { id: "t3", status: "archived" },
        { id: "t4", archivedAt: 5 },
      ],
      [{ id: "a1" }, { id: "a2", archivedAt: 9 }]
    );
    assert.deepEqual(
      [...ids].sort(),
      [automationTabId("a1"), teamTabId("t1"), teamTabId("t2")].sort()
    );
  });
});

describe("staleWorkspaceTabs", () => {
  const open = [teamTabId("t1"), teamTabId("t2"), teamTabId("t3"), automationTabId("t1"), "s1"];

  it("drops archived and deleted tabs of its kind only", () => {
    const listed = new Set(["t1", "t2"]);
    const live = new Set(["t1"]);
    const before = new Set(["t1", "t2", "t3"]);
    assert.deepEqual(staleWorkspaceTabs(open, "team", listed, live, before), [
      teamTabId("t2"),
      teamTabId("t3"),
    ]);
  });

  it("leaves an id the list has not had yet", () => {
    const listed = new Set(["t1"]);
    assert.deepEqual(staleWorkspaceTabs(open, "team", listed, listed, null), []);
    assert.deepEqual(staleWorkspaceTabs(open, "team", listed, listed, new Set(["t1"])), []);
  });

  it("checks automations against their own list", () => {
    const empty = new Set<string>();
    assert.deepEqual(staleWorkspaceTabs(open, "automation", empty, empty, new Set(["t1"])), [
      automationTabId("t1"),
    ]);
  });
});
