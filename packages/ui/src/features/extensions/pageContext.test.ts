import assert from "node:assert/strict";
import { test } from "node:test";
import { framePoint, pageContext } from "./pageContext.ts";

test("a page's context has one shape, with the older names beside it", () => {
  const sidebar = pageContext({ extensionId: "prs", viewId: "list", kind: "sidebar", params: { projectId: "p1" } });
  assert.deepEqual(sidebar, {
    extensionId: "prs",
    viewId: "list",
    kind: "sidebar",
    params: { projectId: "p1" },
    projectId: "p1",
  });
  const panel = pageContext({ extensionId: "x", viewId: "board", kind: "panel", params: {} });
  assert.equal(panel.panel, "board");
  const block = pageContext({ extensionId: "x", viewId: "kanban", kind: "chat-block", params: { source: "a", language: "kanban" } });
  assert.equal(block.code, "a");
  assert.equal(block.language, "kanban");
});

test("a page can't take the place of who it is through its params", () => {
  const ctx = pageContext({ extensionId: "x", viewId: "v", kind: "window", params: { extensionId: "other", kind: "panel" } });
  assert.equal(ctx.extensionId, "x");
  assert.equal(ctx.kind, "window");
});

test("framePoint follows the frame's place and zoom", () => {
  assert.deepEqual(framePoint({ x: 10, y: 20 }, { left: 100, top: 50, width: 300 }, 300), { x: 110, y: 70 });
  assert.deepEqual(framePoint({ x: 10, y: 20 }, { left: 100, top: 50, width: 450 }, 300), { x: 115, y: 80 });
});
