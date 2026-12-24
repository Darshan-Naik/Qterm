import { test } from "node:test";
import assert from "node:assert/strict";
import { groupScripts, nextPackageManager, recentNames } from "./scripts.ts";

test("groupScripts puts running, pinned and recent before the rest, each script once", () => {
  const groups = groupScripts(["dev", "build", "test", "lint", "docs"], {
    running: new Set(["test", "gone"]),
    pinned: ["lint", "build", "removed"],
    recent: ["test", "docs", "build"],
  });
  assert.deepEqual(
    groups.map((g) => [g.id, g.names]),
    [
      ["running", ["test"]],
      ["pinned", ["lint", "build"]],
      ["recent", ["docs"]],
      ["all", ["dev"]],
    ]
  );
});

test("recentNames keeps the last five, latest first", () => {
  assert.deepEqual(recentNames({ a: 1, b: 6, c: 3, d: 4, e: 5, f: 2 }), ["b", "e", "d", "c", "f"]);
  assert.deepEqual(recentNames({}), []);
});

test("nextPackageManager cycles and clears the override back at the detected one", () => {
  assert.equal(nextPackageManager("npm", "npm"), "pnpm");
  assert.equal(nextPackageManager("pnpm", "npm"), "yarn");
  assert.equal(nextPackageManager("bun", "npm"), "");
  assert.equal(nextPackageManager("yarn", "bun"), "");
  assert.equal(nextPackageManager("bun", undefined), "npm");
});
