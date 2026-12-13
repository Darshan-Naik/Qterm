import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { errorMessage } from "./errorMessage.ts";
import {
  adapterDisplayLabel,
  filterInstalledAdapters,
  getProvider,
  normalizeProviderId,
  providerDescription,
  providerLabel,
  providerSignInCommand,
  registerProvider,
} from "./providers.ts";

describe("provider registry", () => {
  it("normalizes canonical IDs, aliases, and prefixes", () => {
    assert.equal(normalizeProviderId("claude"), "claude");
    assert.equal(normalizeProviderId("Claude Code"), "claude");
    assert.equal(normalizeProviderId("antigravity"), "agy");
    assert.equal(normalizeProviderId("agy_acp"), "agy");
    assert.equal(normalizeProviderId("codex-cli"), "codex");
    assert.equal(normalizeProviderId("gemini"), "gemini");
    assert.equal(normalizeProviderId("cursor-agent"), "cursor");
    assert.equal(normalizeProviderId("grok"), "grok");
    assert.equal(normalizeProviderId(""), "");
  });

  it("resolves labels, descriptions, and fallback sign-in commands", () => {
    assert.equal(providerLabel("claude"), "Claude Code");
    assert.equal(providerLabel("antigravity"), "Antigravity");
    assert.equal(providerLabel(""), "Terminal");
    assert.equal(providerLabel("unknown-custom"), "Agent");
    assert.ok(providerDescription("codex")?.includes("Codex"));
    assert.equal(providerSignInCommand("claude"), "claude auth login");
    assert.equal(providerSignInCommand("codex"), "codex login");
    assert.equal(providerSignInCommand("gemini"), undefined);
  });

  it("supports registering pluggable custom providers at runtime", () => {
    registerProvider({
      id: "acme-agent",
      label: "Acme Agent",
      description: "Custom workspace agent",
      aliases: ["acme"],
      signInCommand: "acme login",
    });
    assert.equal(normalizeProviderId("acme"), "acme-agent");
    assert.equal(getProvider("acme")?.label, "Acme Agent");
    assert.equal(providerLabel("acme"), "Acme Agent");
    assert.equal(providerDescription("acme-agent"), "Custom workspace agent");
    assert.equal(providerSignInCommand("acme"), "acme login");
  });

  it("filters installed adapters while excluding plain terminals", () => {
    const filtered = filterInstalledAdapters([
      { id: "plain", name: "Plain Terminal", installed: true },
      { id: "claude", name: "Claude Code", installed: true },
      { id: "codex", name: "Codex", installed: false },
    ]);
    assert.deepEqual(
      filtered.map((a) => a.id),
      ["claude"],
    );
    assert.equal(adapterDisplayLabel(filtered, "claude"), "Claude Code");
    assert.equal(adapterDisplayLabel(filtered, "antigravity"), "Antigravity");
    assert.equal(adapterDisplayLabel(filtered, ""), "Default agent");
  });
});

describe("errorMessage", () => {
  it("extracts messages from Error, object, string, or falls back", () => {
    assert.equal(errorMessage(new Error("boom"), "fallback"), "boom");
    assert.equal(errorMessage({ message: "rpc failed" }, "fallback"), "rpc failed");
    assert.equal(errorMessage("plain text", "fallback"), "plain text");
    assert.equal(errorMessage(null, "fallback"), "fallback");
    assert.equal(errorMessage(new Error("   "), "fallback"), "fallback");
  });
});
