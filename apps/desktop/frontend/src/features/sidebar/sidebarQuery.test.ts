import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatSessionAge,
  normalizeSidebarQuery,
  projectMatchesSidebarQuery,
  sessionMatchesQuery,
  textMatchesQuery,
} from "./sidebarQuery.ts";

const NOW = Date.parse("2026-06-01T12:00:00Z");

describe("sidebar query", () => {
  it("normalizes case and surrounding space", () => {
    assert.equal(normalizeSidebarQuery("  Harbor  "), "harbor");
    assert.equal(normalizeSidebarQuery("   "), "");
  });

  it("matches text, sessions, and projects", () => {
    assert.equal(textMatchesQuery("Harbor API", "harbor"), true);
    assert.equal(textMatchesQuery("notes", "harbor"), false);
    assert.equal(textMatchesQuery("notes", ""), true);
    assert.equal(sessionMatchesQuery({ name: "Fix tests", cwd: "/tmp/feat/offline" }, "offline"), true);
    assert.equal(
      projectMatchesSidebarQuery(
        { id: "p1", name: "api", path: "/work/api" },
        [{ projectId: "p1", name: "Rate limit", cwd: "/work/api" }],
        "rate"
      ),
      true
    );
    assert.equal(
      projectMatchesSidebarQuery(
        { id: "p1", name: "api", path: "/work/api" },
        [{ projectId: "p2", name: "Rate limit", cwd: "/other" }],
        "rate"
      ),
      false
    );
    assert.equal(
      projectMatchesSidebarQuery({ id: "p1", name: "Harbor", path: "/work/harbor" }, [], "harb"),
      true
    );
    // Fuzzy abbreviations match across word boundaries.
    assert.equal(textMatchesQuery("Harbor API", "hapi"), true);
    assert.equal(sessionMatchesQuery({ name: "Fix auth tests", cwd: "/work/app" }, "fat"), true);
    assert.equal(textMatchesQuery("Harbor API", "zzz"), false);
  });
});

describe("formatSessionAge", () => {
  it("uses short buckets from the start time", () => {
    assert.equal(formatSessionAge(undefined, NOW), "");
    assert.equal(formatSessionAge("nope", NOW), "");
    assert.equal(formatSessionAge(new Date(NOW - 10_000).toISOString(), NOW), "now");
    assert.equal(formatSessionAge(new Date(NOW - 24 * 60_000).toISOString(), NOW), "24m");
    assert.equal(formatSessionAge(new Date(NOW - 3 * 3_600_000).toISOString(), NOW), "3h");
    assert.equal(formatSessionAge(new Date(NOW - 2 * 86_400_000).toISOString(), NOW), "2d");
    assert.equal(formatSessionAge(new Date(NOW - 21 * 86_400_000).toISOString(), NOW), "3w");
  });
});
