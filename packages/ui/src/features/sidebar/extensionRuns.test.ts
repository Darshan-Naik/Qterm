import { test } from "node:test";
import assert from "node:assert/strict";
import { groupExtensionRuns } from "./extensionRuns.ts";

test("groups only background runs by extension", () => {
  const s = (id: string, extensionId?: string, background?: boolean) => ({
    id, name: id, projectId: "p", cwd: "/", extensionId, background,
  });
  const out = groupExtensionRuns([s("a", "x", true), s("b"), s("c", "y", true), s("d", "x", true), s("e", "x")]);
  assert.deepEqual(out.map(([id, runs]) => [id, runs.map((r) => r.id)]), [["x", ["a", "d"]], ["y", ["c"]]]);
});
