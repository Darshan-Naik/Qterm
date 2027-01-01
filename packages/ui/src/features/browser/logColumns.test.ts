import assert from "node:assert/strict";
import { test } from "node:test";
import { logLayout } from "./logColumns.ts";

test("a narrow inspector gives up the least useful first", () => {
  const shown = (width: number) =>
    Object.entries(logLayout(width))
      .filter(([, on]) => on)
      .map(([name]) => name);
  assert.deepEqual(shown(0), ["size", "type", "method", "time"]);
  assert.deepEqual(shown(700), ["size", "type", "method", "time"]);
  assert.deepEqual(shown(500), ["type", "method", "time"]);
  assert.deepEqual(shown(450), ["foldActions", "type", "method", "time"]);
  assert.deepEqual(shown(320), ["foldActions", "foldTabs", "time"]);
  assert.deepEqual(shown(200), ["foldActions", "foldTabs"]);
});
