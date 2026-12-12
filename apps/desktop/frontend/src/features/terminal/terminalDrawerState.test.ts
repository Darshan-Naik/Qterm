import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clampTerminalDrawerHeight,
  drawerTerminalsForScope,
  openDrawerTabIds,
  removeDrawerTab,
  resolveActiveDrawerTabId,
  resolveTerminalDrawerScope,
  TERMINAL_DRAWER_MAX_HEIGHT,
  TERMINAL_DRAWER_MIN_HEIGHT,
} from "../../lib/terminalDrawerState.ts";
import type { SessionInfo } from "../../store/types.ts";

function makeSession(overrides: Partial<SessionInfo> & { id: string }): SessionInfo {
  return {
    name: overrides.id,
    projectId: "",
    cwd: "/tmp",
    ...overrides,
  };
}

describe("terminalDrawerState", () => {
  it("clamps drawer height to min, max, and viewport limits", () => {
    assert.equal(clampTerminalDrawerHeight(50), TERMINAL_DRAWER_MIN_HEIGHT);
    assert.equal(clampTerminalDrawerHeight(9999), TERMINAL_DRAWER_MAX_HEIGHT);
    assert.equal(clampTerminalDrawerHeight(500, 600), 432);
    assert.equal(clampTerminalDrawerHeight(300, 900), 300);
  });

  it("resolves scope from focused session project, active scope, or Home fallback", () => {
    const projects = [{ id: "p1", name: "App", path: "/app" }];
    const sessions = [
      makeSession({ id: "s1", projectId: "p1", kind: "agent" }),
      makeSession({ id: "s2", projectId: "", kind: "terminal" }),
    ];

    assert.equal(
      resolveTerminalDrawerScope({ sessions, focusedSessionId: "s1", activeScope: "__default__", projects }),
      "p1"
    );
    assert.equal(
      resolveTerminalDrawerScope({ sessions, focusedSessionId: "s2", activeScope: "p1", projects }),
      "p1"
    );
    assert.equal(
      resolveTerminalDrawerScope({ sessions, focusedSessionId: null, activeScope: "__default__", projects }),
      "__default__"
    );
  });

  it("filters only plain shells per scope and excludes agent and bot sessions", () => {
    const sessions = [
      makeSession({ id: "t1", projectId: "p1", kind: "terminal" }),
      makeSession({ id: "t2", projectId: "p1" }),
      makeSession({ id: "a1", projectId: "p1", kind: "agent" }),
      makeSession({ id: "b1", projectId: "p1", kind: "terminal", botId: "bot-1" }),
      makeSession({ id: "h1", projectId: "p1", kind: "terminal" }),
      makeSession({ id: "home1", projectId: "", kind: "terminal" }),
    ];
    const sessionAgents = { h1: "claude" };

    assert.deepEqual(
      drawerTerminalsForScope({ sessions, sessionAgents }, "p1").map((s) => s.id),
      ["t1", "t2"]
    );
    assert.deepEqual(
      drawerTerminalsForScope({ sessions, sessionAgents }, "__default__").map((s) => s.id),
      ["home1"]
    );
  });

  it("seeds tabs when untouched and respects explicit closed tabs while pruning dead ids", () => {
    const sessions = [
      makeSession({ id: "t1", projectId: "p1" }),
      makeSession({ id: "t2", projectId: "p1" }),
    ];
    assert.deepEqual(
      openDrawerTabIds({ sessions, sessionAgents: {}, terminalDrawerTabsByScope: {} }, "p1"),
      ["t1", "t2"]
    );
    assert.deepEqual(
      openDrawerTabIds(
        { sessions, sessionAgents: {}, terminalDrawerTabsByScope: { p1: ["t2", "dead"] } },
        "p1"
      ),
      ["t2"]
    );
    assert.deepEqual(
      openDrawerTabIds(
        { sessions, sessionAgents: {}, terminalDrawerTabsByScope: { p1: [] } },
        "p1"
      ),
      []
    );
  });

  it("selects neighbor tab on close and falls back cleanly when active tab is gone", () => {
    assert.deepEqual(removeDrawerTab(["t1", "t2", "t3"], "t2", "t2"), {
      tabs: ["t1", "t3"],
      activeId: "t3",
    });
    assert.deepEqual(removeDrawerTab(["t1", "t2"], "t2", "t2"), {
      tabs: ["t1"],
      activeId: "t1",
    });
    assert.deepEqual(removeDrawerTab(["t1"], "t1", "t1"), {
      tabs: [],
      activeId: null,
    });
    assert.equal(resolveActiveDrawerTabId(["t1", "t2"], "missing"), "t2");
    assert.equal(resolveActiveDrawerTabId([], "t1"), null);
  });
});
