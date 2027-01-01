import { test } from "node:test";
import assert from "node:assert/strict";
import { filterAccounts, importSummary, offerQuestion, siteLabel } from "./passwordsModel.ts";

const acct = (origin: string, username: string) => ({ id: origin + username, origin, username, updatedAt: 0 });

test("siteLabel drops the scheme and www", () => {
  assert.equal(siteLabel("https://www.example.com"), "example.com");
  assert.equal(siteLabel("http://localhost:3000"), "localhost:3000");
});

test("filterAccounts matches site or username", () => {
  const list = [acct("https://github.com", "ann"), acct("https://gitlab.com", "bob")];
  assert.equal(filterAccounts(list, "").length, 2);
  assert.deepEqual(filterAccounts(list, "HUB").map((a) => a.username), ["ann"]);
  assert.deepEqual(filterAccounts(list, "bob").map((a) => a.origin), ["https://gitlab.com"]);
});

test("importSummary counts and notes unreadable ones", () => {
  assert.equal(importSummary({ ok: true, imported: 1 }, "Chrome"), "Imported 1 password from Chrome");
  assert.equal(
    importSummary({ ok: true, imported: 3, undecryptable: 2 }, "Arc"),
    "Imported 3 passwords from Arc, 2 couldn't be read",
  );
});

test("offerQuestion says save or update", () => {
  assert.equal(offerQuestion("https://a.test", false), "Save the password for a.test?");
  assert.equal(offerQuestion("https://a.test", true), "Update the saved password for a.test?");
});
