import assert from "node:assert/strict";
import { it } from "node:test";
import { matchProviders } from "./matchProviders.ts";

const LIST = [
  { id: "claude", name: "Claude Code", description: "From Anthropic" },
  { id: "openclaude", name: "OpenClaude", description: "Reads the same setup" },
  { id: "kimi", name: "Kimi", description: "Kimi Code CLI" },
];
const ids = (query: string) => matchProviders(LIST, query).map((p) => p.id);

it("finds agents by name before what they are described as", () => {
  assert.deepEqual(ids(""), ["claude", "openclaude", "kimi"]);
  assert.deepEqual(ids("claude"), ["claude", "openclaude"]);
  assert.deepEqual(ids("code"), ["claude", "kimi"]);
  assert.deepEqual(ids("  open  setup "), ["openclaude"]);
  assert.deepEqual(ids("nothing"), []);
});
