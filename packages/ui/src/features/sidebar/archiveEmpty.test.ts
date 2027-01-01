import { test } from "node:test";
import assert from "node:assert/strict";
import { archiveCountLabel, archiveTotal, emptyArchiveTitle } from "./archiveEmpty.ts";

test("names every kind it deletes, leaving out empty ones", () => {
  assert.equal(archiveCountLabel({ sessions: 3, orchestrators: 1, schedules: 2 }), "3 sessions, 1 orchestrator and 2 schedules");
  assert.equal(archiveCountLabel({ sessions: 1, orchestrators: 0, schedules: 1 }), "1 session and 1 schedule");
  assert.equal(archiveCountLabel({ sessions: 0, orchestrators: 2, schedules: 0 }), "2 orchestrators");
  assert.equal(archiveCountLabel({ sessions: 0, orchestrators: 0, schedules: 0 }), "");
});

test("the confirm title counts what goes, in its project when scoped", () => {
  const counts = { sessions: 3, orchestrators: 1, schedules: 2 };
  assert.equal(emptyArchiveTitle(counts), "Delete 3 sessions, 1 orchestrator and 2 schedules?");
  assert.equal(emptyArchiveTitle({ sessions: 0, orchestrators: 1, schedules: 0 }, "Web"), "Delete 1 orchestrator in Web?");
  assert.equal(archiveTotal(counts), 6);
});
