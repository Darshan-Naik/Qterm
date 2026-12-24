import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { NAV_HISTORY_MAX, NavHistoryStack, navSnapshotsEqual, type NavSnapshot } from "./navHistoryCore.ts";

function snap(partial: Partial<NavSnapshot>): NavSnapshot {
  return {
    focusedSessionId: null,
    focusedPaneId: null,
    activeScope: "_default",
    sidebarView: "sessions",
    editorOverlay: null,
    gitPanel: null,
    filesPanel: null,
    browserPanel: null,
    appMode: "workspace",
    settingsPage: "appearance",
    ...partial,
  };
}

describe("navSnapshotsEqual", () => {
  it("treats identical locations as equal", () => {
    const a = snap({ focusedSessionId: "s1", sidebarView: "files" });
    const b = snap({ focusedSessionId: "s1", sidebarView: "files" });
    assert.equal(navSnapshotsEqual(a, b), true);
  });

  it("detects session and view changes", () => {
    const a = snap({ focusedSessionId: "s1" });
    const b = snap({ focusedSessionId: "s2" });
    const c = snap({ focusedSessionId: "s1", sidebarView: "git" });
    assert.equal(navSnapshotsEqual(a, b), false);
    assert.equal(navSnapshotsEqual(a, c), false);
  });

  it("detects panel overlay changes", () => {
    const a = snap({ editorOverlay: null });
    const b = snap({
      editorOverlay: { kind: "file", projectId: "p1", path: "README.md" },
    });
    assert.equal(navSnapshotsEqual(a, b), false);
  });
});

describe("NavHistoryStack", () => {
  let stack: NavHistoryStack;

  beforeEach(() => {
    stack = new NavHistoryStack();
  });

  it("starts with nowhere to go", () => {
    assert.equal(stack.canGoBack(), false);
    assert.equal(stack.canGoForward(), false);
  });

  it("enables back after a second distinct entry", () => {
    stack.push(snap({ focusedSessionId: "a" }));
    assert.equal(stack.canGoBack(), false);
    stack.push(snap({ focusedSessionId: "b" }));
    assert.equal(stack.canGoBack(), true);
    assert.equal(stack.canGoForward(), false);
  });

  it("ignores duplicate consecutive pushes", () => {
    stack.push(snap({ focusedSessionId: "a" }));
    stack.push(snap({ focusedSessionId: "a" }));
    assert.equal(stack.canGoBack(), false);
  });

  it("moves back and forward through the stack", () => {
    stack.push(snap({ focusedSessionId: "a" }));
    stack.push(snap({ focusedSessionId: "b", sidebarView: "files" }));
    stack.push(snap({ focusedSessionId: "c", sidebarView: "git" }));

    assert.equal(stack.back()?.focusedSessionId, "b");
    assert.equal(stack.canGoBack(), true);
    assert.equal(stack.canGoForward(), true);

    assert.equal(stack.back()?.focusedSessionId, "a");
    assert.equal(stack.canGoBack(), false);
    assert.equal(stack.canGoForward(), true);

    assert.equal(stack.forward()?.focusedSessionId, "b");
    assert.equal(stack.canGoBack(), true);
    assert.equal(stack.canGoForward(), true);
  });

  it("truncates forward entries after a branch", () => {
    stack.push(snap({ focusedSessionId: "a" }));
    stack.push(snap({ focusedSessionId: "b" }));
    stack.push(snap({ focusedSessionId: "c" }));
    stack.back();
    stack.back();
    stack.push(snap({ focusedSessionId: "d" }));
    assert.equal(stack.canGoForward(), false);
    assert.equal(stack.canGoBack(), true);
    assert.equal(stack.current()?.focusedSessionId, "d");
  });

  it("steps over places that are gone, and ones that look like here", () => {
    const gone = new Set<string>();
    const s = new NavHistoryStack((place) => !gone.has(place.focusedSessionId ?? ""));
    for (const id of ["a", "b", "a", "c"]) s.push(snap({ focusedSessionId: id }));
    gone.add("a");
    assert.equal(s.back()?.focusedSessionId, "b");
    assert.equal(s.canGoBack(), false);
    assert.equal(s.forward()?.focusedSessionId, "c");
    gone.clear();
    s.back();
    gone.add("b");
    assert.equal(s.current()?.focusedSessionId, "a");
    assert.equal(s.canGoBack(), false);
  });

  it("keeps the most recent places when full", () => {
    for (let i = 0; i <= NAV_HISTORY_MAX; i++) stack.push(snap({ focusedSessionId: `s${i}` }));
    let last = stack.current();
    while (stack.canGoBack()) last = stack.back();
    assert.equal(last?.focusedSessionId, "s1");
  });

  it("notifies subscribers on stack changes", () => {
    let ticks = 0;
    const off = stack.subscribe(() => {
      ticks += 1;
    });
    stack.push(snap({ focusedSessionId: "a" }));
    stack.push(snap({ focusedSessionId: "b" }));
    assert.ok(ticks >= 2);
    off();
  });
});
