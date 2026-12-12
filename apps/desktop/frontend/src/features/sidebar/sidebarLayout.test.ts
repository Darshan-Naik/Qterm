import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  PROJECT_COLOR_TICK_PX,
  PROJECT_TREE_RAIL_PX,
  TOOL_PANEL_DEFAULT_PX,
  toolShellWidth,
} from "./sidebarLayout.ts";

describe("project tree rail", () => {
  it("centers the connector on the project color tick", () => {
    assert.equal(PROJECT_TREE_RAIL_PX, PROJECT_COLOR_TICK_PX / 2);
  });
});

describe("toolShellWidth", () => {
  it("is zero when the tools panel is closed (no permanent rail)", () => {
    assert.equal(toolShellWidth(false), 0);
  });

  it("is the panel width when open", () => {
    assert.equal(toolShellWidth(true), TOOL_PANEL_DEFAULT_PX);
    assert.equal(toolShellWidth(true, 320), 320);
  });
});
