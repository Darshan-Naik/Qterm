import assert from "node:assert/strict";
import { test } from "node:test";
import { botOfTab, botSessionForTab, botSessionIds, type BotSpace } from "./botSpace.ts";
import { panelTabId } from "./panelTabs.ts";
import { orchestratorTabId, scheduleTabId } from "./workspaceTabs.ts";

const ada = { id: "b1", sessionId: "chat1" };
const bob = { id: "b2", sessionId: "chat2" };
const space: BotSpace<typeof ada> = {
  bots: [ada, bob],
  teams: [{ id: "t1", keptBy: "b1" }, { id: "t2" }],
  schedules: [
    { id: "s1", sessionMode: "same", sessionId: "chat1" },
    { id: "s2", sessionMode: "same", sessionId: "mine" },
  ],
  sessions: [{ id: "chat1", botId: "b1" }, { id: "chat2", botId: "b2" }, { id: "worker", keptBy: "b2" }, { id: "mine" }],
};

test("a bot's chat, its workers, its schedules and its files are its own", () => {
  assert.equal(botOfTab("chat1", space), ada);
  assert.equal(botOfTab("worker", space), bob);
  assert.equal(botOfTab(scheduleTabId("s1"), space), ada);
  assert.equal(botOfTab(orchestratorTabId("t1"), space), ada);
  assert.equal(botOfTab(panelTabId({ kind: "file", projectId: null, path: "/x/bots/b2/memory.md" }), space), bob);
});

test("the user's own tabs are nobody's", () => {
  assert.equal(botOfTab("mine", space), undefined);
  assert.equal(botOfTab(scheduleTabId("s2"), space), undefined);
  assert.equal(botOfTab(orchestratorTabId("t2"), space), undefined);
  assert.equal(botOfTab(panelTabId({ kind: "file", projectId: "p", path: "src/bots.ts" }), space), undefined);
  assert.equal(botOfTab(null, space), undefined);
});

test("a bot's sessions are its chat and what works for it", () => {
  assert.deepEqual([...botSessionIds(bob, space)].sort(), ["chat2", "worker"]);
});

test("opening a bot's file keeps the inspector on that bot", () => {
  const bobFile = panelTabId({ kind: "file", projectId: null, path: "/x/bots/b2/MEMORY.md" });
  assert.equal(botSessionForTab(bobFile, "mine", space), "chat2");
  assert.equal(botSessionForTab(bobFile, "worker", space), "worker");
  assert.equal(botSessionForTab(bobFile, null, space), "chat2");
  assert.equal(botSessionForTab(panelTabId({ kind: "file", projectId: "p", path: "src/a.ts" }), "mine", space), null);
});
