import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { errorMessage } from "./errorMessage.ts";
import {
  adapterDisplayLabel,
  agentsInUse,
  getProvider,
  normalizeProviderId,
  providerDescription,
  providerLabel,
  providerSignInCommand,
  registerAgentCLIs,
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

  it("resolves labels, and what main says about each agent once it has", () => {
    assert.equal(providerLabel("claude"), "Claude Code");
    assert.equal(providerLabel("antigravity"), "Antigravity");
    assert.equal(providerLabel(""), "Terminal");
    assert.equal(providerLabel("unknown-custom"), "Agent");
    assert.equal(providerSignInCommand("agy"), undefined);
    registerAgentCLIs([
      { id: "agy", name: "Antigravity CLI", description: "An agent", signInCommand: "agy login" },
      { id: "kimi", name: "Kimi" },
      { id: "plain", name: "Plain Terminal" },
    ]);
    assert.equal(providerLabel("antigravity"), "Antigravity");
    assert.equal(providerDescription("antigravity"), "An agent");
    assert.equal(providerSignInCommand("agy"), "agy login");
    assert.equal(providerLabel("kimi"), "Kimi");
    assert.equal(getProvider("plain"), undefined);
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

  it("offers agents that are installed and switched on", () => {
    const list = [
      { id: "plain", name: "Plain Terminal", installed: true },
      { id: "claude", name: "Claude Code", essential: true, available: true },
      { id: "codex", name: "Codex", essential: true },
      { id: "kimi", name: "Kimi", installed: true },
    ];
    const ids = (disabled: Record<string, boolean>) => agentsInUse(list, disabled).map((a) => a.id);
    assert.deepEqual(ids({}), ["claude", "kimi"]);
    assert.deepEqual(ids({ claude: true }), ["kimi"]);
    // Nothing left that is installed: offer the essential ones still on.
    assert.deepEqual(ids({ claude: true, kimi: true }), ["codex"]);
    assert.deepEqual(agentsInUse(undefined, undefined), []);
    assert.equal(adapterDisplayLabel(list, "claude"), "Claude Code");
    assert.equal(adapterDisplayLabel(list, "antigravity"), "Antigravity");
    assert.equal(adapterDisplayLabel(list, ""), "Default agent");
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
