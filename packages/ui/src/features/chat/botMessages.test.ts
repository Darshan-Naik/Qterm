import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { ChatItem } from "./types.ts";
import {
  hideQuietBotTurns,
  isBotExpressTool,
  isBotInternalMessage,
  isBotJobNews,
  isBotSilentReply,
  parseBotFollowMessage,
  parseBotJobMessage,
  parseBotPeerMessage,
  parseBotSessionMessage,
  parseScheduledPrompt,
  parseOrchestratorMessage,
  showsInBotPopover,
  typedMessages,
} from "./botMessages.ts";

describe("botMessages parsers", () => {
  it("typedMessages leaves out what others sent in the user's place", () => {
    const user = (id: string, text: string): ChatItem => ({ kind: "user", id, text });
    assert.deepEqual(
      typedMessages([
        user("1", " fix it "),
        user("2", "[Job done · Review PR 42 · Core · id job-1]\n\nAll tests pass."),
        user("t", "[Delegated task done · Review · id t1]\n\nTwo bugs."),
        { kind: "assistant", id: "3", text: "Done" },
        user("4", ""),
        user("5", "one\ntwo"),
      ]),
      ["fix it", "one\ntwo"]
    );
  });

  it("parses worker job reports and strips closing", () => {
    const raw =
      "[Job done · Review PR 42 · Core · id job-1]\n\nAll tests pass.\n\n(From your worker, not the user.)";
    const parsed = parseBotJobMessage(raw);
    assert.deepEqual(parsed, {
      what: "done",
      title: "Review PR 42",
      projectName: "Core",
      jobId: "job-1",
      body: "All tests pass.",
    });
    assert.equal(isBotInternalMessage(raw), true);
  });

  it("parses user-cancelled and taken-over job notices", () => {
    const cancelled =
      "[Job cancelled by the user · Lint · Core · id j9]\n\nThe user stopped this job.\n\n(From your worker, not the user.)";
    assert.equal(parseBotJobMessage(cancelled)?.what, "cancelled by the user");

    const taken =
      "[Job taken over by the user · Fix · Core · id j10]\n\nTaken over.\n\n(From your worker, not the user.)";
    assert.equal(parseBotJobMessage(taken)?.what, "taken over by the user");
  });

  it("parses bot-to-bot and bot-to-session peer messages", () => {
    const peer =
      "[From bot · Reviewer · id b1]\n\nCheck auth middleware.\n\n(From another bot, not the user. Answer it with bot_tell.)";
    assert.deepEqual(parseBotPeerMessage(peer), {
      fromName: "Reviewer",
      fromBotId: "b1",
      body: "Check auth middleware.",
    });

    const toSession =
      "[From bot · Reviewer · id b1]\n\nSafe to merge.\n\n(From a bot you asked, not the user.)";
    assert.equal(parseBotPeerMessage(toSession)?.body, "Safe to merge.");
  });

  it("parses session-to-bot messages and followed session updates", () => {
    const asked =
      "[From session · Auth work · id s1]\n\nIs this migration safe?\n\n(From an agent session, not the user. Answer it with bot_answer_session.)";
    assert.deepEqual(parseBotSessionMessage(asked), {
      fromName: "Auth work",
      fromSessionId: "s1",
      body: "Is this migration safe?",
    });

    const follow =
      "[Session needs input · Build · Core · id s2]\n\nAllow running tests?\n\n(From the app, about a session you follow. Not the user.)";
    assert.deepEqual(parseBotFollowMessage(follow), {
      what: "needs input",
      name: "Build",
      projectName: "Core",
      sessionId: "s2",
      body: "Allow running tests?",
    });
  });

  it("parses scheduled runs and team framed messages", () => {
    const sched =
      "[Scheduled run · Morning digest]\nCheck CI status\n\n(Nobody is watching this run and it must not notify the user. Keep the reply short.)";
    assert.deepEqual(parseScheduledPrompt(sched), {
      name: "Morning digest",
      prompt: "Check CI status",
    });

    const botSchedAlert =
      '[Scheduled run · Bot triage]\nCheck open PRs\n\n(Nobody is watching this run. If there is nothing new for the user, or you only started jobs, reply with only "\u2014", unless you were asked to say so. If something can\'t wait, call the notify_user tool with it in one line, then reply.)';
    assert.deepEqual(parseScheduledPrompt(botSchedAlert), {
      name: "Bot triage",
      prompt: "Check open PRs",
    });

    const botSchedAlways =
      '[Scheduled run · Bot pulse]\nCheck deploy\n\n(Nobody is watching this run. If there is nothing new for the user, or you only started jobs, reply with only "\u2014", unless you were asked to say so.)';
    assert.deepEqual(parseScheduledPrompt(botSchedAlways), {
      name: "Bot pulse",
      prompt: "Check deploy",
    });

    const botSchedNever =
      '[Scheduled run · Bot quiet]\nCheck logs\n\n(Nobody is watching this run. If there is nothing new for the user, or you only started jobs, reply with only "\u2014", unless you were asked to say so. It must not notify the user.)';
    assert.deepEqual(parseScheduledPrompt(botSchedNever), {
      name: "Bot quiet",
      prompt: "Check logs",
    });

    const orchestrator =
      "[Team result · Builder · api middleware]\n\nImplemented rate limiting.\n\n(From a teammate, not the user.)";
    assert.deepEqual(parseOrchestratorMessage(orchestrator), {
      kind: "result",
      from: "Builder · api middleware",
      body: "Implemented rate limiting.",
    });
  });

  it("ignores ordinary user prompts", () => {
    assert.equal(parseBotJobMessage("Please review PR 42"), null);
    assert.equal(parseBotPeerMessage("Hello bot"), null);
    assert.equal(parseScheduledPrompt("Run tests"), null);
    assert.equal(parseOrchestratorMessage("Ship it"), null);
    assert.equal(isBotInternalMessage("Hello"), false);
  });
});

describe("hideQuietBotTurns", () => {
  const report = "[Job done · Fix · Core · id j1]\nok\n\n(From your worker, not the user.)";
  it("drops internal turns where the bot said nothing, and the report where it did", () => {
    const items: ChatItem[] = [
      { kind: "user", id: "u1", text: "hi" },
      { kind: "assistant", id: "a1", text: "hello" },
      { kind: "user", id: "u2", text: report },
      { kind: "tool", id: "t1", name: "Read" },
      { kind: "assistant", id: "a2", text: "\u2014" },
      { kind: "user", id: "u3", text: report },
      { kind: "assistant", id: "a3", text: "The fix landed." },
    ];
    assert.deepEqual(
      hideQuietBotTurns(items).map((i) => i.id),
      ["u1", "a1", "a3"]
    );
  });
  it("keeps another bot's message once it was answered, and never lists a mood", () => {
    const peer = "[From bot · Ops · id b2]\n\nFree?\n\n(From another bot, not the user. Answer it with bot_tell.)";
    const items: ChatItem[] = [
      { kind: "user", id: "u1", text: peer },
      { kind: "tool", id: "t1", name: "mcp__qterm__bot_express" },
      { kind: "tool", id: "t2", name: "mcp__qterm__bot_tell" },
      { kind: "assistant", id: "a1", text: "Told Ops I'm free." },
    ];
    assert.deepEqual(
      hideQuietBotTurns(items).map((i) => i.id),
      ["u1", "t2", "a1"]
    );
  });
  it("keeps the same array when nothing is hidden", () => {
    const items: ChatItem[] = [
      { kind: "user", id: "u1", text: "hi" },
      { kind: "assistant", id: "a1", text: "\u2014" },
    ];
    assert.equal(hideQuietBotTurns(items), items);
    assert.equal(isBotSilentReply(" . "), true);
    assert.equal(isBotSilentReply("ok"), false);
  });
});

describe("bot news", () => {
  it("is jobs, followed sessions and the app's own word, not people", () => {
    const report = "[Job done · Fix · Core · id j1]\nok\n\n(From your worker, not the user.)";
    assert.equal(isBotJobNews(report), true);
    assert.equal(isBotJobNews("[Hand this over]\n\nYou are doing this yourself."), true);
    assert.equal(isBotJobNews("[From bot · Ops · id b2]\n\nFree?"), false);
    assert.equal(isBotInternalMessage("[From bot · Ops · id b2]\n\nFree?"), true);
  });
  it("knows the mood call behind any prefix", () => {
    assert.equal(isBotExpressTool("bot_express"), true);
    assert.equal(isBotExpressTool("mcp__plugin_qterm_qterm__bot_express"), true);
    assert.equal(isBotExpressTool("Bash"), false);
    assert.equal(isBotExpressTool(undefined), false);
  });
});

describe("showsInBotPopover", () => {
  const shows = (kind: string, extra: Partial<ChatItem> = {}) =>
    showsInBotPopover({ kind, id: "x", ...extra } as ChatItem);
  it("keeps the conversation", () => {
    assert.equal(shows("user", { text: "Hi" }), true);
    assert.equal(shows("assistant", { text: "Done." }), true);
    assert.equal(shows("recovery"), true);
    assert.equal(shows("notice", { tone: "error", text: "Offline" }), true);
  });
  it("leaves out steps, scheduled prompts, reports and silence", () => {
    assert.equal(shows("tool", { name: "Bash" }), false);
    assert.equal(shows("thinking"), false);
    assert.equal(shows("notice", { text: "Model: Opus" }), false);
    assert.equal(shows("assistant", { text: "\u2014" }), false);
    assert.equal(shows("user", { text: "[Scheduled run · Morning]\nCheck mail" }), false);
    assert.equal(shows("user", { text: "[Job done · Fix · Core · id j1]\nok" }), false);
  });
});
