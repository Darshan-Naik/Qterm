import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clampTerminalDrawerHeight,
  drawerLayout,
  drawerLeaf,
  drawerTerminalsForScope,
  frontDrawerPane,
  groupsFromSplit,
  isPanelTerminal,
  isTerminalDrawerPaneId,
  resolveTerminalDrawerScope,
  shouldAutoCloseTerminalDrawer,
  TERMINAL_DRAWER_MAX_HEIGHT,
  TERMINAL_DRAWER_MIN_HEIGHT,
  TERMINAL_PANEL_CREATED_BY,
} from "../../lib/terminalDrawerState.ts";
import { collectSessionIds, listLeaves, splitPane } from "../../store/splits.ts";
import type { SessionInfo, SplitNode } from "../../store/types.ts";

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
    assert.equal(clampTerminalDrawerHeight(500, 600), 340);
    assert.equal(clampTerminalDrawerHeight(300, 900), 300);
    // A short window keeps room for what is above the panel.
    assert.equal(clampTerminalDrawerHeight(700, 1000), 700);
    assert.equal(clampTerminalDrawerHeight(700, 380), TERMINAL_DRAWER_MIN_HEIGHT);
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
      "__default__"
    );
    assert.equal(
      resolveTerminalDrawerScope({ sessions, focusedSessionId: null, activeScope: "p1", projects }),
      "p1"
    );
    assert.equal(
      resolveTerminalDrawerScope({ sessions, focusedSessionId: null, activeScope: "__default__", projects }),
      "__default__"
    );
    assert.equal(
      resolveTerminalDrawerScope({ sessions, focusedSessionId: null, activeScope: "_default", projects }),
      "__default__"
    );
  });

  it("auto-closes when switching to a scope with no terminals or when the last terminal exits", () => {
    assert.equal(
      shouldAutoCloseTerminalDrawer({ open: true, prevScope: "p1", prevCount: 2, scope: "p2", count: 0 }),
      true
    );
    assert.equal(
      shouldAutoCloseTerminalDrawer({ open: true, prevScope: "p1", prevCount: 2, scope: "p2", count: 1 }),
      false
    );
    assert.equal(
      shouldAutoCloseTerminalDrawer({ open: true, prevScope: "p1", prevCount: 1, scope: "p1", count: 0 }),
      true
    );
    assert.equal(
      shouldAutoCloseTerminalDrawer({ open: false, prevScope: "p1", prevCount: 1, scope: "p2", count: 0 }),
      false
    );
  });

  it("isolates bottom-panel terminals from sidebar sessions, agents, and bots", () => {
    const sessions = [
      makeSession({ id: "t1", projectId: "p1", kind: "terminal", createdBy: TERMINAL_PANEL_CREATED_BY }),
      makeSession({ id: "t2", projectId: "p1", createdBy: TERMINAL_PANEL_CREATED_BY }),
      makeSession({ id: "sidebar-term", projectId: "p1", kind: "terminal" }),
      makeSession({ id: "a1", projectId: "p1", kind: "agent" }),
      makeSession({ id: "b1", projectId: "p1", kind: "terminal", botId: "bot-1" }),
      makeSession({ id: "h1", projectId: "p1", kind: "terminal", createdBy: TERMINAL_PANEL_CREATED_BY }),
      makeSession({ id: "home1", projectId: "", kind: "terminal", createdBy: TERMINAL_PANEL_CREATED_BY }),
      makeSession({ id: "home-sidebar", projectId: "", kind: "terminal" }),
    ];
    const sessionAgents = { h1: "claude" };

    assert.equal(isPanelTerminal(sessions[0]), true);
    assert.equal(isPanelTerminal(sessions[2]), false);
    assert.deepEqual(
      drawerTerminalsForScope({ sessions, sessionAgents }, "p1").map((s) => s.id),
      ["t1", "t2"]
    );
    assert.deepEqual(
      drawerTerminalsForScope({ sessions, sessionAgents }, "__default__").map((s) => s.id),
      ["home1"]
    );
  });

  const shells = ["t1", "t2", "t3"].map((id) =>
    makeSession({ id, projectId: "p1", createdBy: TERMINAL_PANEL_CREATED_BY })
  );
  const layoutWith = (terminalDrawerLayouts: Record<string, SplitNode | null>) =>
    drawerLayout({ sessions: shells, sessionAgents: {}, terminalDrawerLayouts }, "p1");

  it("starts with every shell in one group, the newest in front", () => {
    const layout = layoutWith({});
    assert.deepEqual(collectSessionIds(layout), ["t1", "t2", "t3"]);
    assert.equal(layout?.type === "leaf" && layout.sessionId, "t3");
    assert.equal(isTerminalDrawerPaneId(layout?.id), true);
    // The same group every time it is asked, so the keyboard stays in it.
    assert.equal(layoutWith({})?.id, layout?.id);
    assert.equal(drawerLayout({ sessions: [], sessionAgents: {}, terminalDrawerLayouts: {} }, "p1"), null);
  });

  it("keeps closed tabs closed, and gives the room of a group whose shells are gone away", () => {
    assert.equal(layoutWith({ p1: null }), null);
    const a = drawerLeaf("t1");
    const gone = drawerLeaf("dead");
    assert.deepEqual(layoutWith({ p1: splitPane(a, a.id, "vertical", "dead", "after", gone) }), a);
  });

  it("goes on in the group last worked in, else the first", () => {
    const a = drawerLeaf("t1");
    const b = drawerLeaf("t2");
    const layout = splitPane(a, a.id, "horizontal", "t2", "after", b);
    assert.equal(frontDrawerPane(layout, b.id)?.id, b.id);
    assert.equal(frontDrawerPane(layout, "elsewhere")?.id, a.id);
    assert.equal(frontDrawerPane(null, b.id), null);
  });

  it("reads one row of tabs with a split beside it as two groups", () => {
    const before = {
      terminalDrawerActiveId: "t1",
      terminalDrawerSplitId: "t2",
      terminalDrawerTabsByScope: { p1: ["t1", "t2", "t3"], p2: ["x", "y"], p3: [] },
    };
    const { terminalDrawerLayouts: layouts, terminalDrawerPaneId } = groupsFromSplit(before, 0.3);
    assert.deepEqual(listLeaves(layouts.p1).map((p) => [p.sessionId, p.tabs]), [
      ["t1", ["t1", "t3"]],
      ["t2", ["t2"]],
    ]);
    assert.equal(layouts.p1?.type === "split" && layouts.p1.size, 0.3);
    assert.equal(terminalDrawerPaneId, listLeaves(layouts.p1)[0].id);
    assert.deepEqual(listLeaves(layouts.p2).map((p) => [p.sessionId, p.tabs]), [["y", ["x", "y"]]]);
    assert.equal(layouts.p3, null);
  });
});
