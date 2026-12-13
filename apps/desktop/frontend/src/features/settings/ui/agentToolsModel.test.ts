import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  deriveAgentToolsView,
  isToolInstalled,
  normalizeServerConfig,
  type ToolsCaps,
} from "./agentToolsModel.ts";
import type { AgentToolItem } from "./AgentToolRow.tsx";

describe("agentToolsModel", () => {
  it("normalizes stdio and http/sse server configs regardless of casing", () => {
    assert.deepEqual(
      normalizeServerConfig({ Command: "npx", Args: ["-y", "srv"], Env: { A: "1" } }),
      { type: "stdio", command: "npx", args: ["-y", "srv"], env: { A: "1" } },
    );
    assert.deepEqual(
      normalizeServerConfig({ Type: "HTTP", URL: "https://example.com/mcp", Headers: { X: "y" } }),
      { type: "http", url: "https://example.com/mcp", headers: { X: "y" } },
    );
  });

  it("derives plugins, skills, MCP rows, and marketplace sections cleanly", () => {
    const caps: ToolsCaps = {
      list: true,
      install: true,
      uninstall: true,
      enable: true,
      browse: true,
      kinds: ["plugin", "skill", "mcp", "marketplace"],
    };
    const tools: AgentToolItem[] = [
      {
        id: "alpha@official",
        name: "Alpha",
        kind: "plugin",
        enabled: true,
        skills: [{ name: "lint", description: "Run linter" }],
        mcpServers: [{ name: "alpha-mcp", description: "Alpha server" }],
      },
      {
        id: "beta@official",
        name: "Beta",
        kind: "plugin",
        available: true,
        source: "official",
      },
      {
        id: "official",
        name: "official",
        kind: "marketplace",
      },
    ];

    const view = deriveAgentToolsView(tools, caps, "");
    assert.equal(view.plugins.length, 1);
    assert.equal(view.skillRows.length, 1);
    assert.equal(view.skillRows[0].managedBy, "Alpha");
    assert.equal(view.mcpRows.length, 1);
    assert.equal(view.catalogCount, 1);
    assert.equal(view.marketplaceSections.length, 1);
    assert.equal(isToolInstalled(view.installedIDs, { id: "alpha@other", name: "Alpha", kind: "plugin" }), true);
    assert.equal(isToolInstalled(view.installedIDs, { id: "beta@official", name: "Beta", kind: "plugin" }), false);

    const filtered = deriveAgentToolsView(tools, caps, "linter");
    assert.equal(filtered.plugins.length, 1);
    assert.equal(filtered.skillRows.length, 1);
    assert.equal(filtered.catalogCount, 0);
  });
});
