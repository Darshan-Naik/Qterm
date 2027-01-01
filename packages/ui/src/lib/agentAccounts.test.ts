import assert from "node:assert/strict";
import { test } from "node:test";
import { accountAbout, accountName, repeatedAccounts, type AgentAccount } from "./agentAccountNames.ts";

const account = (over: Partial<AgentAccount>): AgentAccount => ({
  id: "a", adapterId: "x", signedIn: true, active: false, sessions: 0, ...over,
});

test("an account goes by the user's name for it, else who is signed in", () => {
  assert.equal(accountName(account({ name: "Work", email: "me@work" })), "Work");
  assert.equal(accountName(account({ email: "me@work", org: "Acme" })), "me@work (Acme)");
  assert.equal(accountName(account({ id: "own", signedIn: false })), "Main account");
});

test("the line under it says who, where the name doesn't", () => {
  assert.equal(accountAbout(account({ name: "Work", email: "me@work", plan: "max" })), "me@work · Max");
  assert.equal(accountAbout(account({ email: "me@work", plan: "max" })), "Max");
  assert.equal(accountAbout(account({ signedIn: false, email: "me@work" })), "Not signed in");
});

test("the same login twice is told", () => {
  const list = [account({ id: "1", email: "a@b" }), account({ id: "2", email: "a@b", org: "Acme" }), account({ id: "3", email: "a@b" })];
  assert.deepEqual([...repeatedAccounts(list)], ["3"]);
});
