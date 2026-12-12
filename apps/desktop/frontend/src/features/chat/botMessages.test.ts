import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isBotInternalMessage,
  parseBotFollowMessage,
  parseBotJobMessage,
  parseBotPeerMessage,
  parseBotSessionMessage,
  parseScheduledPrompt,
  parseTeamMessage,
} from "./botMessages.ts";

describe("botMessages parsers", () => {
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

    const team =
      "[Team result · Builder · api middleware]\n\nImplemented rate limiting.\n\n(From a teammate, not the user.)";
    assert.deepEqual(parseTeamMessage(team), {
      kind: "result",
      from: "Builder · api middleware",
      body: "Implemented rate limiting.",
    });
  });

  it("ignores ordinary user prompts", () => {
    assert.equal(parseBotJobMessage("Please review PR 42"), null);
    assert.equal(parseBotPeerMessage("Hello bot"), null);
    assert.equal(parseScheduledPrompt("Run tests"), null);
    assert.equal(parseTeamMessage("Ship it"), null);
    assert.equal(isBotInternalMessage("Hello"), false);
  });
});
