import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  agentReferenceId,
  formatReference,
  parseAgentReferenceId,
  parsePullRequests,
  parseReferences,
} from "./references.ts";

const found = (text: string) => parseReferences(text).map((r) => [r.kind, r.slug, r.id]);

describe("references", () => {
  it("reads back what it writes, wherever it stands", () => {
    const session = formatReference("session", "3f2a-9b", "Fix the Login: page!");
    assert.equal(session, "@session:fix-the-login-page:3f2a-9b");
    const project = formatReference("project", "p_1", "日本 web");
    const text = `(${session}) and ${project}, then ${session}`;
    assert.deepEqual(found(text), [
      ["session", "fix-the-login-page", "3f2a-9b"],
      ["project", "日本-web", "p_1"],
      ["session", "fix-the-login-page", "3f2a-9b"],
    ]);
    for (const r of parseReferences(text)) assert.equal(text.slice(r.start, r.end), r.raw);
  });

  it("names one that has no letters after its kind", () => {
    assert.equal(formatReference("session", "x", "!!!"), "@session:session:x");
  });

  it("takes an agent with and without its model", () => {
    for (const model of ["gpt-5.4", "opus-5[1m]", "opus[effort=high,fast=true]", "vendor/model.v2"]) {
      const tag = formatReference("agent", agentReferenceId("cursor", model), `Cursor · ${model}`);
      assert.deepEqual(parseAgentReferenceId(parseReferences(`Ask ${tag}, then stop.`)[0].id), {
        adapterId: "cursor",
        model,
      });
    }
    assert.deepEqual(found("@agent:codex:codex."), [["agent", "codex", "codex"]]);
    assert.deepEqual(parseAgentReferenceId("codex"), { adapterId: "codex" });
  });

  it("leaves addresses and half-typed tags alone", () => {
    assert.deepEqual(found("me@session:x:y @session:x @session:"), []);
  });
});

describe("parsePullRequests", () => {
  it("finds a pull request's own page only", () => {
    const text = "See https://github.com/acme/web/pull/12, not https://github.com/acme/web/pull/12/files";
    assert.deepEqual(
      parsePullRequests(text).map((p) => [p.repo, p.number, text.slice(p.start, p.end)]),
      [["acme/web", 12, "https://github.com/acme/web/pull/12"]]
    );
  });
});
