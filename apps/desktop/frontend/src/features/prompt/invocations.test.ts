import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mcpLabel, parseInvocations, parseMcpToolName, removeInvocation, type PromptNames } from "./invocations.ts";

const names: PromptNames = {
  commands: new Map([
    ["review", { name: "review", description: "Reviews", skill: true }],
    ["compact", { name: "compact" }],
    ["figma:use", { name: "figma:use", skill: true }],
  ]),
  servers: new Map([["linear", { name: "Linear", description: "Issues" }]]),
};

const found = (text: string) => parseInvocations(text, names).map((i) => [i.kind, i.label, text.slice(i.start, i.end)]);

describe("parseInvocations", () => {
  it("finds known commands and skills anywhere", () => {
    assert.deepEqual(found("/review the diff, then /compact."), [
      ["skill", "review", "/review"],
      ["command", "compact", "/compact"],
    ]);
    assert.deepEqual(found("use $figma:use"), [["skill", "figma:use", "$figma:use"]]);
  });

  it("takes a skill named outright, known or not", () => {
    assert.deepEqual(found("/skill:review or /skill:pdf."), [
      ["skill", "review", "/skill:review"],
      ["skill", "pdf", "/skill:pdf"],
    ]);
  });

  it("leaves paths, variables and unknown names as text", () => {
    assert.deepEqual(found("look in /tmp and /usr/bin with $HOME, a/review @src/app.ts"), []);
  });

  it("finds servers by mention, prefix and tool name", () => {
    assert.deepEqual(found("ask @linear or @mcp:notion/search_pages"), [
      ["mcp", "Linear", "@linear"],
      ["mcp", "notion · search pages", "@mcp:notion/search_pages"],
    ]);
    assert.deepEqual(found("/mcp:linear mcp__db__run-query"), [
      ["mcp", "linear", "/mcp:linear"],
      ["mcp", "db · run query", "mcp__db__run-query"],
    ]);
  });
});

describe("removeInvocation", () => {
  const without = (text: string) => removeInvocation(text, parseInvocations(text, names)[0]);
  it("leaves no double or stray space", () => {
    assert.equal(without("please /review this"), "please this");
    assert.equal(without("/review this"), "this");
    assert.equal(without("run /review"), "run");
    assert.equal(without("a\n/review b"), "a\nb");
  });
});

describe("parseMcpToolName", () => {
  it("splits server and tool", () => {
    assert.deepEqual(parseMcpToolName("mcp__my_db__run_query"), { server: "my_db", tool: "run_query" });
    assert.equal(parseMcpToolName("Read"), null);
    assert.equal(parseMcpToolName(undefined), null);
    assert.equal(mcpLabel("db"), "db");
  });
});
