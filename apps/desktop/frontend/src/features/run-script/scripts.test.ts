import { test } from "node:test";
import assert from "node:assert/strict";
import { groupScripts, matchesFilter, nextPackageManager } from "./scripts.ts";

test("matchesFilter matches substrings and subsequences", () => {
  assert.ok(matchesFilter("bd", "build:docs"));
  assert.ok(matchesFilter("", "dev"));
  assert.ok(!matchesFilter("xz", "dev"));
});

test("groupScripts puts running, then pinned, then the rest", () => {
  const groups = groupScripts(["dev", "build", "test"], new Set(["test"]), ["build"]);
  assert.deepEqual(
    groups.map((g) => [g.id, g.names]),
    [
      ["running", ["test"]],
      ["pinned", ["build"]],
      ["all", ["dev"]],
    ]
  );
});

test("nextPackageManager cycles and clears the override back at the detected one", () => {
  assert.equal(nextPackageManager("npm", "npm"), "pnpm");
  assert.equal(nextPackageManager("pnpm", "npm"), "yarn");
  assert.equal(nextPackageManager("bun", "npm"), "");
  assert.equal(nextPackageManager("yarn", "bun"), "");
  assert.equal(nextPackageManager("bun", undefined), "npm");
});
