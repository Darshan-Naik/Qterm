import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { botJobLook, botJobsOf, countBotJobs, isJobWaitingOnUser, jobDetail, type BotJobData } from "./jobs.ts";
import { BOT_MOODS } from "./botPose.ts";

const job = (id: string, status: string, extra: Partial<BotJobData> = {}): BotJobData => ({
  id,
  botId: "b1",
  title: id,
  status,
  ...extra,
});

describe("bot jobs", () => {
  it("only an approval waits on the user; a question goes to the bot", () => {
    assert.equal(isJobWaitingOnUser(job("a", "needs-you")), true);
    assert.equal(isJobWaitingOnUser(job("a", "needs-you", { question: "Which branch?" })), false);
    assert.equal(botJobLook(job("a", "needs-you")).label, "Needs you");
    assert.equal(botJobLook(job("a", "needs-you", { question: "Which?" })).label, "Asking the bot");
  });

  it("counts a worker asking its bot as running", () => {
    const jobs = [job("a", "needs-you"), job("b", "needs-you", { question: "?" }), job("c", "running"), job("d", "done")];
    assert.deepEqual(countBotJobs(jobs), { live: 3, running: 2, needsYou: 1 });
  });

  it("lists one bot's, urgent first and newest first within a kind", () => {
    const jobs = [
      job("old", "done", { endedAt: 1 }),
      job("new", "done", { endedAt: 2 }),
      job("going", "running"),
      job("asks", "needs-you"),
      job("other", "needs-you", { botId: "b2" }),
    ];
    assert.deepEqual(botJobsOf(jobs, "b1").map((j) => j.id), ["asks", "going", "new", "old"]);
  });

  it("says what a job asks, else what came of it", () => {
    assert.equal(jobDetail(job("a", "needs-you", { question: "\n\n## **Which** one?\nmore", result: "x" })), "**Which** one?");
    assert.equal(jobDetail(job("a", "done", { question: "old", result: "- `pnpm test` passed" })), "`pnpm test` passed");
    assert.equal(jobDetail(job("a", "running")), "");
  });
});

describe("bot moods", () => {
  it("are the ones the bot is offered, in the same order", () => {
    const go = readFileSync(new URL("../../../../../apps/desktop/internal/bots/moods.go", import.meta.url), "utf8");
    const list = go.slice(go.indexOf("var Moods"), go.indexOf("// NeutralMood"));
    assert.deepEqual([...list.matchAll(/"([a-z]+)"/g)].map((m) => m[1]), [...BOT_MOODS]);
  });
});
