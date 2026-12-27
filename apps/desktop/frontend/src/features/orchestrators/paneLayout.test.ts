import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_ORCHESTRATOR_LAYOUT,
  readOrchestratorLayout,
  resizePanes,
  swapPanes,
} from "./paneLayout.ts";

describe("orchestrator view layout", () => {
  it("reads what was saved, and fills in the rest", () => {
    assert.deepEqual(readOrchestratorLayout({}), DEFAULT_ORCHESTRATOR_LAYOUT);
    const moved = { ...DEFAULT_ORCHESTRATOR_LAYOUT, log: false, order: ["log", "chat", "graph"] as const };
    assert.deepEqual(readOrchestratorLayout(moved as never), moved);
    assert.deepEqual(readOrchestratorLayout({ order: ["chat", "chat", "x"], sizes: { graph: -1 } }), DEFAULT_ORCHESTRATOR_LAYOUT);
  });

  it("keeps a layout saved before panes could be moved", () => {
    const old = readOrchestratorLayout({ graph: true, log: false, chat: true, chatFirst: true });
    assert.deepEqual(old.order, ["chat", "graph", "log"]);
    assert.equal(old.log, false);
  });

  it("never comes back blank", () => {
    const blank = readOrchestratorLayout({ graph: false, log: false, chat: false });
    assert.ok(blank.graph && blank.log && blank.chat);
  });

  it("swaps and resizes without touching the third pane", () => {
    assert.deepEqual(swapPanes(["graph", "chat", "log"], "graph", "log"), ["log", "chat", "graph"]);
    assert.deepEqual(resizePanes({ graph: 40, chat: 40, log: 24 }, "graph", "chat", 0.25), {
      graph: 20,
      chat: 60,
      log: 24,
    });
  });
});
