import assert from "node:assert/strict";
import { it } from "node:test";
import type { AgentCLI } from "../../../lib/providers.ts";
import { providerAbilities, splitProviders, type ProviderFilter } from "./providerList.ts";

const LIST: AgentCLI[] = [
  { id: "plain", name: "Plain Terminal", installed: true },
  { id: "kimi", name: "Kimi", installed: true, features: { chat: true } },
  { id: "aider", name: "Aider", available: true },
  { id: "claude", name: "Claude Code", installed: true, features: { chat: true } },
  { id: "trae", name: "Trae" },
  { id: "goose", name: "Goose", featured: true, features: { chat: true } },
  { id: "codex", name: "Codex", essential: true, features: { chat: true } },
];

const split = (query = "", filter: ProviderFilter = "all", disabled = {}) => {
  const { here, missing } = splitProviders(LIST, { query, filter, disabled, defaultId: "claude" });
  return [here.map((c) => c.id), missing.map((c) => c.id)];
};

it("lists what is here, then what could be installed", () => {
  assert.deepEqual(split(), [["claude", "kimi", "aider"], ["codex", "goose", "trae"]]);
  assert.deepEqual(split("", "all", { kimi: true }), [["claude", "aider", "kimi"], ["codex", "goose", "trae"]]);
  assert.deepEqual(split("", "installed"), [["claude", "kimi", "aider"], []]);
  assert.deepEqual(split("", "chat"), [["claude", "kimi"], ["codex", "goose"]]);
  assert.deepEqual(split("ai"), [["aider"], []]);
});

it("says what an agent can do", () => {
  assert.deepEqual(providerAbilities(LIST[2]), ["Terminal only"]);
  assert.deepEqual(providerAbilities({ id: "x", name: "X", features: { chat: true, resume: true, appTools: true } }), [
    "Chat",
    "Resume",
    "Bots and orchestrators",
  ]);
});
