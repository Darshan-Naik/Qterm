import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { TOOL_PANEL_DEFAULT_PX, toolShellWidth } from "./sidebarLayout.ts";

describe("toolShellWidth", () => {
  it("is zero when the tools panel is closed (no permanent rail)", () => {
    assert.equal(toolShellWidth(false), 0);
  });

  it("is the panel width when open", () => {
    assert.equal(toolShellWidth(true), TOOL_PANEL_DEFAULT_PX);
    assert.equal(toolShellWidth(true, 320), 320);
  });
});
