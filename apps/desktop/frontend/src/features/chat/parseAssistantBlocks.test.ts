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

test("parseAssistantBlocks hands claimed fences to extensions, over built-in cards", () => {
  const src = ["```chart", "{}", "```", "```Bash", "ls", "```", "```py", "x", "```"].join("\n");
  const blocks = parseAssistantBlocks(src, new Set(["chart", "bash"]));
  assert.deepEqual(
    blocks.map((b) => (b.type === "extension" ? `ext:${b.language}` : b.type)),
    ["ext:chart", "ext:bash", "text"]
  );
  // Unclaimed, the built-in card still applies; a still-streaming fence stays text.
  assert.equal(parseAssistantBlocks("```chart\n{}\n```")[0]?.type, "chart");
  assert.equal(parseAssistantBlocks("```chart\n{", new Set(["chart"]))[0]?.type, "text");
});
