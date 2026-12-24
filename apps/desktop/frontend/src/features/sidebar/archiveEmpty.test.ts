import { test } from "node:test";
import assert from "node:assert/strict";
import { archiveCountLabel, archiveTotal, emptyArchiveTitle } from "./archiveEmpty.ts";

test("names every kind it deletes, leaving out empty ones", () => {
  assert.equal(archiveCountLabel({ sessions: 3, orchestrators: 1, automations: 2 }), "3 sessions, 1 orchestrator and 2 automations");
  assert.equal(archiveCountLabel({ sessions: 1, orchestrators: 0, automations: 1 }), "1 session and 1 automation");
  assert.equal(archiveCountLabel({ sessions: 0, orchestrators: 2, automations: 0 }), "2 orchestrators");
  assert.equal(archiveCountLabel({ sessions: 0, orchestrators: 0, automations: 0 }), "");
});

test("the confirm title counts what goes, in its project when scoped", () => {
  const counts = { sessions: 3, orchestrators: 1, automations: 2 };
  assert.equal(emptyArchiveTitle(counts), "Delete 3 sessions, 1 orchestrator and 2 automations?");
  assert.equal(emptyArchiveTitle({ sessions: 0, orchestrators: 1, automations: 0 }, "Web"), "Delete 1 orchestrator in Web?");
  assert.equal(archiveTotal(counts), 6);
});
