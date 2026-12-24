import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { commandMenuItems, mentionMenuItems } from "./promptMenuItems.ts";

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
});

describe("mentionMenuItems", () => {
  const files = ["src/app.ts", "docs/linear.md"];
  it("puts servers ahead of files", () => {
    const items = mentionMenuItems("", files, servers);
    assert.deepEqual(labels(items), ["@mcp:linear", "@mcp:notion", "app.ts", "linear.md"]);
    assert.equal(items[0].insert, "@mcp:linear ");
    assert.equal(items[2].insert, "@src/app.ts ");
  });

  it("offers only servers after the prefix", () => {
    assert.deepEqual(labels(mentionMenuItems("mcp:", files, servers)), ["@mcp:linear", "@mcp:notion"]);
  });
});
