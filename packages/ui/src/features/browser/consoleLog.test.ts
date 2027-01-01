import assert from "node:assert/strict";
import { test } from "node:test";
import { isConsoleError, isConsoleProblem, matchesConsole } from "./consoleLog.ts";

test("warnings are problems, not errors", () => {
  const of = (level: string) => ({ level, text: "", at: 0 });
  assert.deepEqual(["error", "warn", "log", "info", "debug"].filter((l) => isConsoleError(of(l))), ["error"]);
  assert.deepEqual(["error", "warn", "log", "info", "debug"].filter((l) => isConsoleProblem(of(l))), ["error", "warn"]);
});

test("a line is found by its words or where it came from", () => {
  const line = { level: "log", text: "Loaded Items", source: "https://example.com/app.js:12", at: 0 };
  assert.ok(matchesConsole(line, ""));
  assert.ok(matchesConsole(line, "items"));
  assert.ok(matchesConsole(line, "app.js"));
  assert.ok(!matchesConsole(line, "missing"));
  assert.ok(!matchesConsole({ level: "log", text: "x", at: 0 }, "app.js"));
});
