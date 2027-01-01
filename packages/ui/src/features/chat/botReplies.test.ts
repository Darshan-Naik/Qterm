import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isBotSilentReply, parseBotFollowMessage, splitBotReply } from "./botMessages.ts";
import { botReplies, repeatedWarningIds } from "./botReplies.ts";
import type { ChatItem } from "./types.ts";

const item = (id: string, kind: ChatItem["kind"], text = ""): ChatItem => ({ id, kind, text });

describe("splitBotReply and isBotSilentReply", () => {
  it("takes an opening connection warning off the reply", () => {
    assert.deepEqual(splitBotReply("⚠️ Warning: VPN is disconnected\nAll clear."), {
      warning: "VPN is disconnected",
      body: "All clear.",
    });
    assert.deepEqual(splitBotReply("**⚠️ Warning: Slack offline**\nChecked PRs."), {
      warning: "Slack offline",
      body: "Checked PRs.",
    });
    assert.deepEqual(splitBotReply("Plain reply"), { warning: null, body: "Plain reply" });
  });

  it("treats a standalone warning as something said, and warning + em dash as silence", () => {
    assert.equal(isBotSilentReply("—"), true);
    assert.equal(isBotSilentReply("⚠️ Warning: VPN is down\n—"), true);
    assert.equal(isBotSilentReply("⚠️ Warning: VPN is down"), false);
    assert.equal(isBotSilentReply("⚠️ Warning: VPN is down\nDone."), false);
  });
});

describe("botReplies", () => {
  it("groups assistant items per turn, skips silent replies, and drops a live tail while working", () => {
    const items: ChatItem[] = [
      item("u1", "user", "hi"),
      item("a1", "assistant", "First"),
      item("t1", "tool", ""),
      item("a2", "assistant", "Second"),
      item("u2", "user", "[Job done · x · y · id j1]\nok"),
      item("a3", "assistant", "—"),
      item("u3", "user", "status"),
      item("a4", "assistant", "Writing"),
    ];
    assert.deepEqual(botReplies(items, false), [
      { firstId: "a1", itemId: "a2" },
      { firstId: "a4", itemId: "a4" },
    ]);
    assert.deepEqual(botReplies(items, true), [{ firstId: "a1", itemId: "a2" }]);
  });
});

describe("repeatedWarningIds", () => {
  it("flags only consecutive assistant replies carrying the same warning", () => {
    const items: ChatItem[] = [
      item("a1", "assistant", "⚠️ Warning: VPN off\nOne"),
      item("u1", "user", "again"),
      item("a2", "assistant", "⚠️ Warning: VPN off\nTwo"),
      item("a3", "assistant", "⚠️ Warning: Slack off\nThree"),
      item("a4", "assistant", "Normal"),
      item("a5", "assistant", "⚠️ Warning: Slack off\nFive"),
    ];
    assert.deepEqual([...repeatedWarningIds(items)], ["a2"]);
  });
});

describe("parseBotFollowMessage", () => {
  it("recognises handover and stop follow updates", () => {
    for (const what of [
      "finished a turn",
      "needs input",
      "taken over by the user",
      "given back by the user",
      "stopped by the user",
    ] as const) {
      const parsed = parseBotFollowMessage(
        `[Session ${what} · Fix auth · App · id s1]\nDetails\n(From the app, about a session you follow. Not the user.)`
      );
      assert.equal(parsed?.what, what);
      assert.equal(parsed?.sessionId, "s1");
    }
  });
});
