import { test } from "node:test";
import assert from "node:assert/strict";
import {
  groupScripts,
  matchesFilter,
  parseMakefileTargets,
  parsePackageJson,
  pickPackageManager,
  scriptCommand,
} from "./scripts.ts";

test("parsePackageJson reads scripts and the declared manager", () => {
  const parsed = parsePackageJson(
    JSON.stringify({ packageManager: "pnpm@9.1.0", scripts: { dev: "vite", build: "tsc", bad: 1 } })
  );
  assert.deepEqual(parsed, { scripts: ["dev", "build"], declared: "pnpm" });
  assert.equal(parsePackageJson("{nope"), null);
  assert.deepEqual(parsePackageJson("{}"), { scripts: [], declared: null });
});

test("pickPackageManager prefers the declared one, then lock files", () => {
  assert.equal(pickPackageManager("yarn", ["pnpm"]), "yarn");
  assert.equal(pickPackageManager(null, ["bun", "npm"]), "bun");
  assert.equal(pickPackageManager(null, []), "npm");
});

test("scriptCommand quotes odd names", () => {
  assert.equal(scriptCommand("pnpm", "build:web"), "pnpm run build:web");
  assert.equal(scriptCommand("npm", "my script"), "npm run 'my script'");
});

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

test("parseMakefileTargets extracts plain targets and skips special/pattern rules", () => {
  const targets = parseMakefileTargets(
    ".PHONY: dev build\nVAR := 1\ndev: ## start\n\techo dev\nbuild:\n\techo build\n%.o: %.c\ndev:\n"
  );
  assert.deepEqual(targets, ["dev", "build"]);
});
