import { test } from "node:test";
import assert from "node:assert/strict";
import { currentRailProject, projectInitials, railShowsNames } from "./projectRailModel.ts";

test("project initials", () => {
  assert.equal(projectInitials("qterm"), "QT");
  assert.equal(projectInitials("my-app"), "MA");
  assert.equal(projectInitials("Web site v2"), "WS");
  assert.equal(projectInitials(""), "?");
});

test("rail names projects once wide enough", () => {
  assert.equal(railShowsNames(56), false);
  assert.equal(railShowsNames(200), true);
});

test("current project falls back to Home", () => {
  assert.equal(currentRailProject("p1", ["p1", "p2"], "_default"), "p1");
  assert.equal(currentRailProject("gone", ["p1"], "_default"), "_default");
  assert.equal(currentRailProject("_default", ["p1"], "_default"), "_default");
});
