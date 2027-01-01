import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { BOT_TEMPLATES } from "./botTemplates.ts";

describe("BOT_TEMPLATES", () => {
  it("provides blank plus a rich catalog of unique practical templates", () => {
    assert.equal(BOT_TEMPLATES[0]?.id, "blank");
    assert.ok(BOT_TEMPLATES.length >= 12, `expected >= 12 templates, got ${BOT_TEMPLATES.length}`);

    const ids = new Set<string>();
    for (const t of BOT_TEMPLATES) {
      assert.ok(t.id.trim().length > 0);
      assert.ok(!ids.has(t.id), `duplicate template id: ${t.id}`);
      ids.add(t.id);
      assert.ok(t.label.trim().length > 0);
      if (t.id !== "blank") {
        assert.ok(t.name.trim().length > 0, `${t.id} missing name`);
        assert.ok(t.purpose.trim().length > 0, `${t.id} missing purpose`);
        assert.ok(t.soul.trim().length > 80, `${t.id} soul too short`);
      }
    }

    for (const required of [
      "reviewer",
      "pr-shepherd",
      "bug-triager",
      "release-assistant",
      "docs-keeper",
      "security-reviewer",
      "ci-watcher",
      "test-writer",
      "session-manager",
      "calendar-keeper",
      "day-summary",
    ]) {
      assert.ok(ids.has(required), `missing expected template ${required}`);
    }
  });
});
