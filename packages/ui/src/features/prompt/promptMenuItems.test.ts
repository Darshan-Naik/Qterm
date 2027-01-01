import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fileIndex } from "./promptMatch.ts";
import { commandMenuItems, mentionMenuItems, pullRequestMenuItems } from "./promptMenuItems.ts";
import type { PromptTags } from "./promptSources.ts";

const commands = [{ name: "review", skill: true }, { name: "/compact" }, { name: "btw", app: true }];
const servers = [{ name: "linear" }, { name: "notion", description: "Docs" }];
const labels = (items: { label: string }[]) => items.map((i) => i.label);

describe("commandMenuItems", () => {
  it("lists commands before a name is typed, without servers", () => {
    const items = commandMenuItems("", commands, servers);
    assert.deepEqual(labels(items), ["/review", "/compact", "/btw"]);
    assert.deepEqual(items.map((i) => i.kind), ["skill", "command", undefined]);
  });

  it("adds servers that match, first when asked for by prefix", () => {
    assert.deepEqual(labels(commandMenuItems("noti", commands, servers)), ["/mcp:notion"]);
    assert.deepEqual(labels(commandMenuItems("mcp:", commands, servers)).slice(0, 2), ["/mcp:linear", "/mcp:notion"]);
    assert.deepEqual(labels(commandMenuItems("mcp:lin", commands, servers)), ["/mcp:linear"]);
  });
  it("keeps skill descriptions to the first sentence", () => {
    const [item] = commandMenuItems("", [{ name: "review", description: "Review changes. Also does\nmore things.", skill: true }], []);
    assert.equal(item.detail, "Review changes.");
  });
});

describe("mentionMenuItems", () => {
  const search = fileIndex(["src/app.ts", "docs/linear.md", "my dir/a b.md", "src/cli-output.ts"]);
  const tags: PromptTags = {
    sessions: [{ id: "s1", name: "Fix login", projectId: "p1", where: "web", color: "#111111" }],
    projects: [{ id: "p1", name: "web", path: "/code/web", color: "#111111" }],
    agents: [
      {
        adapterId: "codex",
        name: "Codex",
        models: [
          { id: "gpt-5.4", label: "GPT-5.4" },
          { id: "opus", label: "Opus" },
        ],
      },
    ],
  };
  const offer = (typed: string) => mentionMenuItems(typed, search, servers, tags);

  it("opens on what isn't a file", () => {
    assert.deepEqual(labels(offer("")), [
      "Fix login",
      "web",
      "Codex",
      "Codex · GPT-5.4",
      "Codex · Opus",
      "@mcp:linear",
      "@mcp:notion",
      "app.ts",
      "linear.md",
      "a b.md",
      "cli-output.ts",
    ]);
  });

  it("ranks every source together so a name typed out beats scattered file letters", () => {
    const items = offer("app");
    assert.equal(items[0].insert, "@src/app.ts");
    assert.equal(offer("a b.md").length, 0);
    assert.equal(offer("b.md")[0].insert, '@"my dir/a b.md"');
    assert.equal(offer("opus")[0].label, "Codex · Opus");
  });

  it("goes in as a tag that holds the id", () => {
    assert.equal(offer("fix")[0].insert, "@session:fix-login:s1");
    assert.equal(offer("codex gpt")[0].insert, "@agent:codex-gpt-5.4:codex/gpt-5.4");
  });

  it("offers only what is asked for by prefix", () => {
    assert.deepEqual(labels(offer("mcp:")), ["@mcp:linear", "@mcp:notion"]);
    assert.deepEqual(labels(offer("session:")), ["Fix login"]);
    assert.deepEqual(labels(offer("agent:gpt")), ["Codex · GPT-5.4"]);
  });
});

describe("pullRequestMenuItems", () => {
  it("goes in as its address", () => {
    const url = "https://github.com/a/b/pull/7";
    const [item] = pullRequestMenuItems("7", [{ number: 7, title: "Fix login", url, state: "open", author: "sam" }]);
    assert.deepEqual([item.label, item.insert, item.detail], ["#7", url, "Fix login · sam"]);
  });
});
