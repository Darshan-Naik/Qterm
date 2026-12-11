import assert from "node:assert/strict";
import { test } from "node:test";
import { parseAssistantBlocks } from "./parseAssistantBlocks.ts";

test("parseAssistantBlocks splits shell and mermaid fences", () => {
  const blocks = parseAssistantBlocks(
    ["Here you go:", "```bash", "echo hi", "```", "", "```mermaid", "flowchart TD", "  A-->B", "```"].join("\n")
  );
  assert.equal(blocks[0]?.type, "text");
  assert.equal(blocks[1]?.type, "shell");
  if (blocks[1]?.type === "shell") assert.equal(blocks[1].code, "echo hi");
  assert.equal(blocks[2]?.type, "mermaid");
});
