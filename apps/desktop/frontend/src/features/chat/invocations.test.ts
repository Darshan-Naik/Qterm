import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  parseChatInvocations,
  parseMcpToolName,
  removeInvocationFromDraft,
  skillOfToolCall,
} from "./invocations.ts";

describe("parseChatInvocations", () => {
  it("finds skills and MCP servers, leaving paths and app commands alone", () => {
    const text = "/review then /mcp:github/list_issues and $audit in /usr/bin with /btw";
    const found = parseChatInvocations(text, {
      commands: [{ name: "review", description: "Review the diff" }],
    });
    assert.deepEqual(
      found.map((f) => [f.kind, f.raw, f.label, f.description]),
      [
        ["skill", "/review", "review", "Review the diff"],
        ["mcp", "/mcp:github/list_issues", "github · list issues", undefined],
        ["skill", "$audit", "audit", undefined],
      ]
    );
    for (const f of found) assert.equal(text.slice(f.start, f.end), f.raw);
  });

  it("reads mcp__ tool names and @server for known servers only", () => {
    const text = "use @linear and @notes then mcp__slack__post_message.";
    const found = parseChatInvocations(text, { mcpServers: new Set(["linear"]) });
    assert.deepEqual(
      found.map((f) => [f.kind, f.raw]),
      [
        ["mcp", "@linear"],
        ["mcp", "mcp__slack__post_message"],
      ]
    );
  });

  it("ignores tokens inside words", () => {
    assert.deepEqual(parseChatInvocations("a/b me$x foo@bar"), []);
  });
});

describe("invocation helpers", () => {
  it("removes a chip's text without a double space", () => {
    const draft = "run /review now";
    const [inv] = parseChatInvocations(draft);
    assert.equal(removeInvocationFromDraft(draft, inv), "run now");
    const lead = "/review now";
    assert.equal(removeInvocationFromDraft(lead, parseChatInvocations(lead)[0]), "now");
  });

  it("splits MCP tool names and reads Skill calls", () => {
    assert.deepEqual(parseMcpToolName("mcp__github__create_pr"), { server: "github", tool: "create_pr" });
    assert.equal(parseMcpToolName("Read"), null);
    assert.equal(skillOfToolCall("Skill", { skill: " pdf " }), "pdf");
    assert.equal(skillOfToolCall("Read", { skill: "pdf" }), null);
  });
});
